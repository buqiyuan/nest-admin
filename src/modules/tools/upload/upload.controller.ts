import type { UploadedFileInfo } from './upload.dto'
import { BadRequestException, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-node'

import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger'
import { ApiSecurityAuth } from '~/common/decorators/swagger.decorator'
import { AuthUser } from '~/modules/auth/decorators/auth-user.decorator'

import { definePermission, Perm } from '~/modules/auth/decorators/permission.decorator'
import { FileUploadDto } from './upload.dto'
import { UploadService } from './upload.service'

export const permissions = definePermission('upload', {
  UPLOAD: 'upload',
} as const)

@ApiSecurityAuth()
@ApiTags('Tools - 上传模块')
@Controller('upload')
export class UploadController {
  constructor(private uploadService: UploadService) {}

  @Post()
  @Perm(permissions.UPLOAD)
  @ApiOperation({ summary: '上传' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 10 },
    // 浏览器按 UTF-8 发送文件名，multer 默认按 latin1 解码会导致中文乱码
    defParamCharset: 'utf8',
  }))
  async upload(@UploadedFile() file: UploadedFileInfo | undefined, @AuthUser() user: IAuthUser) {
    if (!file)
      throw new BadRequestException('Have not any file to upload!')

    const path = await this.uploadService.saveFile(file, user.uid)
    return { filename: path }
  }
}
