/** 列举结果中的一个对象 */
export interface StorageObject {
  key: string
  /** 字节数 */
  size: number
  mimeType: string
  lastModified: Date
}

/** 单个对象的详细信息 */
export interface StorageObjectDetail extends StorageObject {
  /** 内容摘要（七牛 hash / S3 ETag） */
  etag: string
  /** 自定义元数据，键名统一为小写 */
  metadata: Record<string, string>
}

export interface StorageListPage {
  objects: StorageObject[]
  /** 使用 delimiter 列举时折叠出的「子目录」前缀，以 delimiter 结尾 */
  prefixes: string[]
  /** 下一页游标；null 表示已列举完 */
  nextMarker: string | null
}

export interface StorageListOptions {
  prefix: string
  /** 传入时按该分隔符折叠子目录；不传则递归列出前缀下的全部对象 */
  delimiter?: string
  marker?: string
  limit: number
}

export interface CopyPair {
  from: string
  to: string
}

/** 浏览器直传凭证。不同驱动的直传方式不同，前端按 driver 选择上传实现 */
export type UploadTicket
  = | { driver: 'qiniu', key: string, token: string }
    | { driver: 's3', key: string, url: string, method: 'PUT', headers: Record<string, string> }

export interface UploadRequest {
  key: string
  /** 字节数，S3 会把它签进上传链接，上传时内容长度必须一致 */
  size: number
  mimeType: string
  /** 写入对象元数据，用于在文件详情里显示上传人 */
  uploaderId: number
}

/** 网盘元数据键名 */
export const STORAGE_METADATA = {
  UPLOADER: 'uploader',
  MARK: 'mark',
} as const

/**
 * 对象存储端口。只提供与目录无关的原语，网盘的目录语义（前缀 + 分隔符）在 NetDiskManageService 中实现，
 * 新增驱动只需实现这些方法。同时作为依赖注入令牌使用。
 */
export abstract class ObjectStorage {
  abstract list(options: StorageListOptions): Promise<StorageListPage>

  /** 对象不存在时返回 null */
  abstract stat(key: string): Promise<StorageObjectDetail | null>

  /** 写入空对象，用于表示目录 */
  abstract putEmpty(key: string): Promise<void>

  /** 批量复制，目标已存在时覆盖 */
  abstract copy(pairs: CopyPair[]): Promise<void>

  /** 批量移动，目标已存在时覆盖 */
  abstract move(pairs: CopyPair[]): Promise<void>

  abstract delete(keys: string[]): Promise<void>

  /** 合并写入自定义元数据，保留已有元数据与内容类型 */
  abstract setMetadata(key: string, metadata: Record<string, string>): Promise<void>

  abstract createUploadTicket(request: UploadRequest): Promise<UploadTicket>

  abstract getDownloadUrl(key: string): Promise<string>

  /** 图片预览地址：支持图片处理的驱动返回缩略图，否则返回原图 */
  abstract getPreviewUrl(key: string): Promise<string>
}
