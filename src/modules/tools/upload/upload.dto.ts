import { ApiProperty } from '@nestjs/swagger'

/** multer 内存存储解析出的文件，platform-node 未导出该类型 */
export interface UploadedFileInfo {
  fieldname: string
  originalname: string
  encoding: string
  mimetype: string
  size: number
  buffer: Buffer
}

/** 仅用于 Swagger 描述 multipart 请求体 */
export class FileUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: '文件' })
  file: unknown
}
