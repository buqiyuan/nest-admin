import { BadRequestException, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import dayjs from 'dayjs'
import { Repository } from 'typeorm'

import { Storage } from '~/modules/tools/storage/storage.entity'
import {
  fileRename,
  getExtname,
  getFilePath,
  getFileType,
  getSize,
  saveLocalFile,
} from '~/utils/file.util'

import { UploadedFileInfo } from './upload.dto'

/** 上传目录与接口同源提供静态访问，禁止可被浏览器当作页面或脚本执行的文件 */
const FORBIDDEN_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'shtml',
  'js',
  'mjs',
  'cjs',
])

@Injectable()
export class UploadService {
  constructor(
    @InjectRepository(Storage)
    private storageRepository: Repository<Storage>,
  ) {}

  /**
   * 保存文件到本地并记录上传信息，返回访问路径
   */
  async saveFile(file: UploadedFileInfo, userId: number): Promise<string> {
    const fileName = file.originalname
    const extName = getExtname(fileName)
    if (FORBIDDEN_EXTENSIONS.has(extName.toLowerCase()))
      throw new BadRequestException('不支持上传该类型的文件')

    const type = getFileType(extName)
    const name = fileRename(fileName)
    const currentDate = dayjs().format('YYYY-MM-DD')
    const path = getFilePath(name, currentDate, type)

    await saveLocalFile(file.buffer, name, currentDate, type)

    await this.storageRepository.save({
      name,
      fileName,
      extName,
      path,
      type,
      size: getSize(file.size),
      userId,
    })

    return path
  }
}
