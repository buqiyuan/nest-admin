import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

export type FileType = 'file' | 'dir'

export class SFileInfo {
  @ApiProperty({ description: '文件id' })
  id: string

  @ApiProperty({
    description: '文件类型',
    enum: ['file', 'dir'],
  })
  type: FileType

  @ApiProperty({ description: '文件名称' })
  name: string

  @ApiProperty({ description: '存入时间', type: Date })
  putTime?: Date

  @ApiProperty({ description: '文件大小, byte单位' })
  fsize?: number

  @ApiProperty({ description: '文件的mime-type' })
  mimeType?: string

  @ApiProperty({ description: '所属目录' })
  belongTo?: string
}

export class SFileList {
  @ApiProperty({
    description: '文件列表',
    type: [SFileInfo],
  })
  list: SFileInfo[]

  @ApiProperty({ description: '下一页游标，null 表示已加载完毕', nullable: true, type: String })
  marker: string | null
}

/** 浏览器直传凭证，按 driver 选择上传方式 */
export class UploadTicketInfo {
  @ApiProperty({
    description: '存储驱动',
    enum: ['qiniu', 's3'],
  })
  driver: 'qiniu' | 's3'

  @ApiProperty({ description: '对象键（完整路径）' })
  key: string

  @ApiPropertyOptional({ description: 'qiniu：上传凭证，配合 qiniu-js 使用' })
  token?: string

  @ApiPropertyOptional({ description: 's3：预签名上传地址' })
  url?: string

  @ApiPropertyOptional({
    description: 's3：上传使用的 HTTP 方法',
    enum: ['PUT'],
  })
  method?: 'PUT'

  @ApiPropertyOptional({
    description: 's3：上传时必须原样携带的请求头',
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  headers?: Record<string, string>
}

export class SFileInfoDetail {
  @ApiProperty({ description: '文件大小，单位为字节（Byte）' })
  fsize: number

  @ApiProperty({ description: '文件内容摘要（七牛 hash / S3 ETag）' })
  hash: string

  @ApiProperty({ description: '文件MIME类型' })
  mimeType: string

  @ApiProperty({ description: '文件上传时间', type: Date })
  putTime: Date

  @ApiProperty({ description: '上传人' })
  uploader: string

  @ApiProperty({ description: '文件备注' })
  mark?: string
}
