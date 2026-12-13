import type { IOssConfig } from '~/config'

import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import {
  CopyPair,
  ObjectStorage,
  StorageListOptions,
  StorageListPage,
  StorageObjectDetail,
  UploadRequest,
  UploadTicket,
} from './object-storage'

/** DeleteObjects 单次最多 1000 个键 */
const DELETE_BATCH_SIZE = 1000
/** 复制没有批量接口，限制并发避免触发服务端限流 */
const COPY_CONCURRENCY = 8
const UPLOAD_URL_EXPIRES_IN = 10 * 60
const DOWNLOAD_URL_EXPIRES_IN = 60 * 60

/** S3 元数据通过 HTTP 请求头传输，只允许 ASCII，中文等字符需要编码后存储 */
function encodeMetadata(metadata: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(metadata).map(([name, value]) => [
    name,
    encodeURIComponent(value),
  ]))
}

function decodeMetadata(metadata: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(Object.entries(metadata).map(([name, value]) => {
    try {
      return [
        name,
        decodeURIComponent(value),
      ]
    }
    catch {
      // 其他工具写入的、未经编码的值原样返回
      return [name, value]
    }
  }))
}

async function runConcurrently<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let index = 0
  const workers = Array.from({
    length: Math.min(limit, items.length),
  }, async () => {
    while (index < items.length)
      await task(items[index++])
  })
  await Promise.all(workers)
}

/**
 * S3 协议实现，兼容 AWS S3、MinIO、Cloudflare R2、阿里云 OSS、腾讯云 COS 等。
 * 服务端操作走 S3_ENDPOINT，签发给浏览器的链接走 S3_PUBLIC_ENDPOINT（两者在 docker 部署中通常不同）。
 */
export class S3ObjectStorage extends ObjectStorage {
  private readonly client: S3Client
  private readonly publicClient: S3Client
  private readonly bucket: string

  constructor(config: IOssConfig['s3']) {
    super()
    const base = {
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    }
    this.client = new S3Client({ ...base, endpoint: config.endpoint })
    this.publicClient = new S3Client({ ...base, endpoint: config.publicEndpoint })
    this.bucket = config.bucket
  }

  async list({ prefix, delimiter, marker, limit }: StorageListOptions): Promise<StorageListPage> {
    const result = await this.client.send(new ListObjectsV2Command({
      Bucket: this.bucket,
      Prefix: prefix || undefined,
      Delimiter: delimiter || undefined,
      ContinuationToken: marker || undefined,
      MaxKeys: limit,
    }))
    return {
      // ListObjectsV2 不返回内容类型，需要时通过 stat 获取
      objects: (result.Contents ?? []).map(item => ({
        key: item.Key!,
        size: item.Size ?? 0,
        mimeType: '',
        lastModified: item.LastModified ?? new Date(0),
      })),
      prefixes: (result.CommonPrefixes ?? []).map(item => item.Prefix!),
      nextMarker: result.IsTruncated
        ? result.NextContinuationToken ?? null
        : null,
    }
  }

  async stat(key: string): Promise<StorageObjectDetail | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))
      return {
        key,
        size: head.ContentLength ?? 0,
        mimeType: head.ContentType ?? '',
        lastModified: head.LastModified ?? new Date(0),
        etag: (head.ETag ?? '').replaceAll('"', ''),
        metadata: decodeMetadata(head.Metadata),
      }
    }
    catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404)
        return null
      throw error
    }
  }

  async putEmpty(key: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: '' }))
  }

  async copy(pairs: CopyPair[]): Promise<void> {
    await runConcurrently(pairs, COPY_CONCURRENCY, async ({ from, to }) => {
      await this.client.send(new CopyObjectCommand({
        Bucket: this.bucket,
        CopySource: this.copySource(from),
        Key: to,
      }))
    })
  }

  async move(pairs: CopyPair[]): Promise<void> {
    // S3 没有移动操作，先全部复制成功再删除源对象，中途失败时不会丢数据
    await this.copy(pairs)
    await this.delete(pairs.map(pair => pair.from))
  }

  async delete(keys: string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += DELETE_BATCH_SIZE) {
      const result = await this.client.send(new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: {
          Objects: keys.slice(start, start + DELETE_BATCH_SIZE).map(Key => ({ Key })),
          Quiet: true,
        },
      }))
      if (result.Errors?.length)
        throw new Error(`删除失败：${result.Errors.map(e => `${e.Key}(${e.Code})`).join(', ')}`)
    }
  }

  async setMetadata(key: string, metadata: Record<string, string>): Promise<void> {
    // S3 的元数据只能整体替换：复制到自身并带上合并后的元数据，内容类型需要显式保留
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))
    await this.client.send(new CopyObjectCommand({
      Bucket: this.bucket,
      CopySource: this.copySource(key),
      Key: key,
      MetadataDirective: 'REPLACE',
      ContentType: head.ContentType,
      // head.Metadata 中已有的值保持存储时的编码形式
      Metadata: {
        ...head.Metadata,
        ...encodeMetadata(metadata),
      },
    }))
  }

  async createUploadTicket({ key, size, mimeType, uploaderId }: UploadRequest): Promise<UploadTicket> {
    const headers = {
      'Content-Type': mimeType,
      'x-amz-meta-uploader': String(uploaderId),
    }
    const url = await getSignedUrl(this.publicClient, new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: mimeType,
      // 内容长度签入链接：浏览器实际上传的大小与申请时不一致会被拒绝，以此限制文件大小
      ContentLength: size,
      Metadata: {
        uploader: String(uploaderId),
      },
    }), {
      expiresIn: UPLOAD_URL_EXPIRES_IN,
      // 元数据保留在请求头中签名，而不是挪到查询参数里，浏览器上传时需带上这些请求头
      unhoistableHeaders: new Set(['x-amz-meta-uploader']),
    })
    return {
      driver: 's3',
      key,
      url,
      method: 'PUT',
      headers,
    }
  }

  async getDownloadUrl(key: string): Promise<string> {
    return getSignedUrl(this.publicClient, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: DOWNLOAD_URL_EXPIRES_IN,
    })
  }

  async getPreviewUrl(key: string): Promise<string> {
    return this.getDownloadUrl(key)
  }

  /** CopySource 需要对键做 URL 编码，路径分隔符保留 */
  private copySource(key: string) {
    return `${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`
  }
}
