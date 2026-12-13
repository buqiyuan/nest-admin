import type { IOssConfig } from '~/config'

import * as qiniu from 'qiniu'

import { QINIU_STATUS_NOT_FOUND, QINIU_STATUS_PARTIAL } from '~/constants/oss.constant'

import {
  CopyPair,
  ObjectStorage,
  STORAGE_METADATA,
  StorageListOptions,
  StorageListPage,
  StorageObjectDetail,
  UploadRequest,
  UploadTicket,
} from './object-storage'

/** 七牛 batch 单次最多 1000 个操作 */
const BATCH_SIZE = 1000
/** 私有空间下载链接有效期（秒） */
const PRIVATE_URL_EXPIRES_IN = 10 * 60 * 60
/** 预览使用七牛图片处理生成缩略图，减少预览流量 */
const PREVIEW_IMAGE_STYLE = 'imageView2/2/w/500/h/210'

type QiniuCallback = (err: Error | undefined, body: any, info: { statusCode: number, statusMessage?: string }) => void

/** 七牛 putTime 从 Unix 纪元起按 100 纳秒计数，除以 10000 才是毫秒 */
function fromQiniuPutTime(putTime: number | string): Date {
  return new Date(Number(putTime) / 10000)
}

/**
 * 把七牛 SDK 的回调风格包装成 Promise。
 * @param invoke 调用 SDK 方法，并把回调传给它
 * @param allowNotFound 为 true 时「条目不存在」（612）解析为 null 而不是报错
 */
function call<T = any>(invoke: (callback: QiniuCallback) => void, allowNotFound = false): Promise<T | null> {
  return new Promise((resolve, reject) => {
    invoke((err, body, info) => {
      if (err)
        return reject(err)
      if (info.statusCode === 200)
        return resolve(body)
      if (allowNotFound && info.statusCode === QINIU_STATUS_NOT_FOUND)
        return resolve(null)
      if (info.statusCode === QINIU_STATUS_PARTIAL)
        return reject(new Error('七牛批量操作部分失败，请刷新后检查结果'))
      reject(new Error(`Qiniu Error Code: ${info.statusCode}, Info: ${info.statusMessage}`))
    })
  })
}

export class QiniuObjectStorage extends ObjectStorage {
  private readonly mac: qiniu.auth.digest.Mac
  private readonly qiniuConf: qiniu.conf.Config
  private readonly bucketManager: qiniu.rs.BucketManager

  constructor(private readonly config: IOssConfig['qiniu']) {
    super()
    this.mac = new qiniu.auth.digest.Mac(config.accessKey, config.secretKey)
    this.qiniuConf = new qiniu.conf.Config({ zone: config.zone })
    this.bucketManager = new qiniu.rs.BucketManager(this.mac, this.qiniuConf)
  }

  async list({ prefix, delimiter, marker, limit }: StorageListOptions): Promise<StorageListPage> {
    const body = await call(cb => this.bucketManager.listPrefix(this.config.bucket, {
      prefix,
      delimiter: delimiter ?? '',
      marker: marker ?? '',
      limit,
    }, cb))
    return {
      objects: (body?.items ?? []).map((item: any) => ({
        key: item.key,
        size: Number(item.fsize),
        mimeType: item.mimeType,
        lastModified: fromQiniuPutTime(item.putTime),
      })),
      prefixes: body?.commonPrefixes ?? [],
      nextMarker: body?.marker || null,
    }
  }

  async stat(key: string): Promise<StorageObjectDetail | null> {
    const body = await call(cb => this.bucketManager.stat(this.config.bucket, key, cb), true)
    if (!body)
      return null

    // 自定义元数据在 x-qn-meta 下，键名带有 changeHeaders 加上的「!」前缀
    const metadata: Record<string, string> = {}
    for (const [name, value] of Object.entries<string>(body['x-qn-meta'] ?? {}))
      metadata[name.replace(/^!/, '').toLowerCase()] = value
    if (body.endUser)
      metadata[STORAGE_METADATA.UPLOADER] = body.endUser

    return {
      key,
      size: Number(body.fsize),
      // stat 的 mimeType 后面有时会粘上 /x-qn-meta，真正的类型在第一段
      mimeType: String(body.mimeType).split('/x-qn-meta')[0],
      lastModified: fromQiniuPutTime(body.putTime),
      etag: body.hash,
      metadata,
    }
  }

  async putEmpty(key: string): Promise<void> {
    // 七牛不接受空内容，用一个空格占位
    const uploader = new qiniu.form_up.FormUploader(this.qiniuConf)
    const token = new qiniu.rs.PutPolicy({ scope: `${this.config.bucket}:${key}` }).uploadToken(this.mac)
    await call(cb => uploader.put(token, key, ' ', new qiniu.form_up.PutExtra(), cb))
  }

  async copy(pairs: CopyPair[]): Promise<void> {
    await this.batch(pairs.map(({ from, to }) =>
      qiniu.rs.copyOp(this.config.bucket, from, this.config.bucket, to, { force: true })))
  }

  async move(pairs: CopyPair[]): Promise<void> {
    await this.batch(pairs.map(({ from, to }) =>
      qiniu.rs.moveOp(this.config.bucket, from, this.config.bucket, to, { force: true })))
  }

  async delete(keys: string[]): Promise<void> {
    await this.batch(keys.map(key => qiniu.rs.deleteOp(this.config.bucket, key)))
  }

  async setMetadata(key: string, metadata: Record<string, string>): Promise<void> {
    await call(cb => this.bucketManager.changeHeaders(this.config.bucket, key, metadata, cb))
  }

  async createUploadTicket({ key, size, uploaderId }: UploadRequest): Promise<UploadTicket> {
    const token = new qiniu.rs.PutPolicy({
      // 限定只能上传到这个键；insertOnly 拒绝覆盖同名文件
      scope: `${this.config.bucket}:${key}`,
      insertOnly: 1,
      fsizeLimit: size,
      endUser: String(uploaderId),
    }).uploadToken(this.mac)
    return { driver: 'qiniu', key, token }
  }

  async getDownloadUrl(key: string): Promise<string> {
    return this.signUrl(key)
  }

  async getPreviewUrl(key: string): Promise<string> {
    // 私有空间的处理参数必须参与签名，所以拼在签名之前
    return this.signUrl(`${key}?${PREVIEW_IMAGE_STYLE}`)
  }

  private signUrl(keyWithQuery: string): string {
    if (this.config.access === 'private') {
      const deadline = Math.floor(Date.now() / 1000) + PRIVATE_URL_EXPIRES_IN
      return this.bucketManager.privateDownloadUrl(this.config.domain, keyWithQuery, deadline)
    }
    return this.bucketManager.publicDownloadUrl(this.config.domain, keyWithQuery)
  }

  private async batch(operations: string[]): Promise<void> {
    for (let start = 0; start < operations.length; start += BATCH_SIZE)
      await call(cb => this.bucketManager.batch(operations.slice(start, start + BATCH_SIZE), cb))
  }
}
