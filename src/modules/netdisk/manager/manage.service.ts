import { basename, extname } from 'node:path'
import { Injectable } from '@nestjs/common'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import {
  NETDISK_COPY_SUFFIX,
  NETDISK_DELIMITER,
  NETDISK_HANDLE_MAX_ITEM,
  NETDISK_LIMIT,
  NETDISK_MAX_UPLOAD_SIZE,
} from '~/constants/oss.constant'
import { UserService } from '~/modules/user/user.service'
import { generateRandomValue } from '~/utils'

import { CopyPair, ObjectStorage, STORAGE_METADATA } from '../storage/object-storage'
import { SFileInfo, SFileInfoDetail, SFileList, UploadTicketInfo } from './manage.class'
import { FileOpItem, UploadTicketDto } from './manage.dto'

/** 递归处理文件夹时最多涉及的对象数，避免一次请求处理过多对象 */
const MAX_TRANSFER_ITEMS = NETDISK_HANDLE_MAX_ITEM * 10

/**
 * 网盘业务。对象存储没有真正的目录：目录就是以「/」结尾的键前缀，
 * 空目录用一个以「/」结尾的空对象占位。具体存储由 ObjectStorage（七牛 / S3）实现。
 */
@Injectable()
export class NetDiskManageService {
  constructor(
    private readonly storage: ObjectStorage,
    private readonly userService: UserService,
  ) {}

  /**
   * 获取文件列表
   * @param prefix 当前目录，根目录为空字符串，其余以 / 结尾；搜索时忽略
   * @param marker 下一页游标
   * @param keyword 搜索关键字，非空时跨目录按名称匹配
   */
  async getFileList(prefix = '', marker = '', keyword = ''): Promise<SFileList> {
    if (keyword)
      return this.search(keyword, marker)

    const page = await this.storage.list({
      prefix,
      delimiter: NETDISK_DELIMITER,
      marker,
      limit: NETDISK_LIMIT,
    })
    const dirs: SFileInfo[] = page.prefixes.map(dirPrefix => ({
      id: generateRandomValue(10),
      type: 'dir',
      name: dirPrefix.slice(prefix.length, -NETDISK_DELIMITER.length),
    }))
    const files: SFileInfo[] = page.objects
      // 当前目录自身的占位对象不展示
      .filter(object => object.key !== prefix)
      .map(object => ({
        id: generateRandomValue(10),
        type: 'file',
        name: object.key.slice(prefix.length),
        fsize: object.size,
        mimeType: object.mimeType,
        putTime: object.lastModified,
      }))
    return {
      list: [
        ...dirs,
        ...files,
      ],
      marker: page.nextMarker,
    }
  }

  /** 搜索不能按目录折叠，只能按键递归翻页，在本页内按名称过滤 */
  private async search(keyword: string, marker: string): Promise<SFileList> {
    const page = await this.storage.list({ prefix: '', marker, limit: NETDISK_LIMIT })
    const list: SFileInfo[] = []
    for (const object of page.objects) {
      const isDir = object.key.endsWith(NETDISK_DELIMITER)
      const segments = (isDir
        ? object.key.slice(0, -NETDISK_DELIMITER.length)
        : object.key).split(NETDISK_DELIMITER)
      const name = segments.pop() ?? ''
      if (!name.includes(keyword))
        continue
      list.push(isDir
        ? {
            id: generateRandomValue(10),
            type: 'dir',
            name,
            belongTo: segments.join(NETDISK_DELIMITER),
          }
        : {
            id: generateRandomValue(10),
            type: 'file',
            name,
            fsize: object.size,
            mimeType: object.mimeType,
            putTime: object.lastModified,
            belongTo: segments.join(NETDISK_DELIMITER),
          })
    }
    return { list, marker: page.nextMarker }
  }

  async getFileInfo(name: string, path: string): Promise<SFileInfoDetail> {
    const detail = await this.storage.stat(`${path}${name}`)
    if (!detail)
      throw new BusinessException(ErrorEnum.OSS_FILE_NOT_FOUND)

    return {
      fsize: detail.size,
      hash: detail.etag,
      mimeType: detail.mimeType,
      putTime: detail.lastModified,
      uploader: await this.resolveUploader(detail.metadata[STORAGE_METADATA.UPLOADER]),
      mark: detail.metadata[STORAGE_METADATA.MARK] ?? '',
    }
  }

  /** 元数据里只存了用户 id；用户被删除后显示为空 */
  private async resolveUploader(uploaderId?: string): Promise<string> {
    if (!uploaderId)
      return ''
    return this.userService.getAccountInfo(Number(uploaderId))
      .then(user => user.username)
      .catch(() => '')
  }

  async mark(name: string, path: string, mark: string): Promise<void> {
    const key = `${path}${name}`
    if (!await this.storage.stat(key))
      throw new BusinessException(ErrorEnum.OSS_FILE_NOT_FOUND)
    await this.storage.setMetadata(key, { [STORAGE_METADATA.MARK]: mark })
  }

  async createDir(path: string, dirName: string): Promise<void> {
    const key = `${path}${dirName}${NETDISK_DELIMITER}`
    if (await this.exists(key))
      throw new BusinessException(ErrorEnum.OSS_FILE_OR_DIR_EXIST)
    await this.storage.putEmpty(key)
  }

  /** 签发浏览器直传凭证。同名文件不允许覆盖 */
  async createUploadTicket({ path, name, size, mimeType }: UploadTicketDto, uploaderId: number): Promise<UploadTicketInfo> {
    if (size > NETDISK_MAX_UPLOAD_SIZE)
      throw new BusinessException(ErrorEnum.OSS_FILE_TOO_LARGE)
    const key = `${path}${name}`
    if (await this.storage.stat(key))
      throw new BusinessException(ErrorEnum.OSS_FILE_OR_DIR_EXIST)

    return this.storage.createUploadTicket({ key, size, mimeType, uploaderId })
  }

  async getDownloadUrl(path: string, name: string): Promise<string> {
    return this.storage.getDownloadUrl(`${path}${name}`)
  }

  async getPreviewUrl(path: string, name: string): Promise<string> {
    return this.storage.getPreviewUrl(`${path}${name}`)
  }

  async rename(path: string, item: FileOpItem, toName: string): Promise<void> {
    if (item.type === 'file') {
      const target = `${path}${toName}`
      if (await this.storage.stat(target))
        throw new BusinessException(ErrorEnum.OSS_FILE_OR_DIR_EXIST)
      await this.storage.move([
        { from: `${path}${item.name}`, to: target },
      ])
      return
    }

    const target = this.dirKey(path, toName)
    if (await this.exists(target))
      throw new BusinessException(ErrorEnum.OSS_FILE_OR_DIR_EXIST)
    await this.transferDir(this.dirKey(path, item.name), target, 'move')
  }

  async delete(items: FileOpItem[], dir: string): Promise<void> {
    const fileKeys = items.filter(item => item.type === 'file').map(item => `${dir}${item.name}`)
    if (fileKeys.length)
      await this.storage.delete(fileKeys)

    for (const item of items.filter(item => item.type === 'dir'))
      await this.storage.delete(await this.listAllKeys(this.dirKey(dir, item.name)))
  }

  /** 复制到目标目录，名称追加「的副本」，与目标中的同名项区分 */
  async copy(items: FileOpItem[], fromDir: string, toDir: string): Promise<void> {
    const filePairs = items.filter(item => item.type === 'file').map((item) => {
      const ext = extname(item.name)
      return { from: `${fromDir}${item.name}`, to: `${toDir}${basename(item.name, ext)}${NETDISK_COPY_SUFFIX}${ext}` }
    })
    if (filePairs.length)
      await this.storage.copy(filePairs)

    for (const item of items.filter(item => item.type === 'dir'))
      await this.transferDir(this.dirKey(fromDir, item.name), this.dirKey(toDir, `${item.name}${NETDISK_COPY_SUFFIX}`), 'copy')
  }

  /** 剪切到目标目录，保持原名 */
  async move(items: FileOpItem[], fromDir: string, toDir: string): Promise<void> {
    if (fromDir === toDir)
      throw new BusinessException(ErrorEnum.OSS_NO_OPERATION_REQUIRED)

    const filePairs = items.filter(item => item.type === 'file')
      .map(item => ({ from: `${fromDir}${item.name}`, to: `${toDir}${item.name}` }))
    if (filePairs.length)
      await this.storage.move(filePairs)

    for (const item of items.filter(item => item.type === 'dir'))
      await this.transferDir(this.dirKey(fromDir, item.name), this.dirKey(toDir, item.name), 'move')
  }

  /** 目录对应的键前缀，必须以分隔符结尾，否则 a/ 会误匹配 ab/ */
  private dirKey(parent: string, name: string) {
    return `${parent}${name}${NETDISK_DELIMITER}`
  }

  /** 目录可能只是其他对象的公共前缀而没有占位对象，所以要同时看前缀下有没有对象 */
  private async exists(key: string): Promise<boolean> {
    if (await this.storage.stat(key))
      return true
    if (!key.endsWith(NETDISK_DELIMITER))
      return false
    const page = await this.storage.list({ prefix: key, limit: 1 })
    return page.objects.length > 0
  }

  /** 把一个目录下的全部对象复制或移动到另一个前缀下 */
  private async transferDir(fromPrefix: string, toPrefix: string, mode: 'copy' | 'move'): Promise<void> {
    if (toPrefix.startsWith(fromPrefix))
      throw new BusinessException(ErrorEnum.OSS_ILLEGAL_TARGET)

    const pairs: CopyPair[] = (await this.listAllKeys(fromPrefix))
      .map(key => ({ from: key, to: `${toPrefix}${key.slice(fromPrefix.length)}` }))
    if (!pairs.length)
      return
    if (mode === 'copy')
      await this.storage.copy(pairs)
    else
      await this.storage.move(pairs)
  }

  /** 先列出全部键再操作：边列举边移动 / 删除时，部分存储的翻页游标会失效 */
  private async listAllKeys(prefix: string): Promise<string[]> {
    const keys: string[] = []
    let marker: string | null = ''
    do {
      const page = await this.storage.list({ prefix, marker: marker || undefined, limit: NETDISK_HANDLE_MAX_ITEM })
      keys.push(...page.objects.map(object => object.key))
      if (keys.length > MAX_TRANSFER_ITEMS)
        throw new BusinessException(ErrorEnum.OSS_EXCEE_MAXIMUM_QUANTITY)
      marker = page.nextMarker
    } while (marker)
    return keys
  }
}
