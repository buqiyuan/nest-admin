import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BusinessException } from '~/common/exceptions/biz.exception'

import {
  CopyPair,
  ObjectStorage,
  StorageListOptions,
  StorageListPage,
  StorageObjectDetail,
  UploadRequest,
  UploadTicket,
} from '../storage/object-storage'
import { NetDiskManageService } from './manage.service'

/** 内存实现，只为验证网盘的目录语义；不分页 */
class MemoryStorage extends ObjectStorage {
  readonly objects = new Map<string, { size: number, metadata: Record<string, string> }>()

  seed(...keys: string[]) {
    for (const key of keys) {
      this.objects.set(key, {
        size: key.endsWith('/')
          ? 0
          : 3,
        metadata: {},
      })
    }
    return this
  }

  keys() {
    return [
      ...this.objects.keys(),
    ].sort()
  }

  async list({ prefix, delimiter }: StorageListOptions): Promise<StorageListPage> {
    const prefixes = new Set<string>()
    const objects: StorageListPage['objects'] = []
    for (const [key, { size }] of this.objects) {
      if (!key.startsWith(prefix))
        continue
      const rest = key.slice(prefix.length)
      const cut = delimiter
        ? rest.indexOf(delimiter)
        : -1
      if (delimiter && cut !== -1 && cut < rest.length - 1) {
        prefixes.add(prefix + rest.slice(0, cut + 1))
      }
      else if (delimiter && cut !== -1 && rest !== '') {
        prefixes.add(key)
      }
      else {
        objects.push({
          key,
          size,
          mimeType: 'text/plain',
          lastModified: new Date(0),
        })
      }
    }
    return {
      objects,
      prefixes: [...prefixes].sort(),
      nextMarker: null,
    }
  }

  async stat(key: string): Promise<StorageObjectDetail | null> {
    const object = this.objects.get(key)
    return object
      ? {
          key,
          size: object.size,
          mimeType: 'text/plain',
          lastModified: new Date(0),
          etag: 'etag',
          metadata: object.metadata,
        }
      : null
  }

  async putEmpty(key: string) {
    this.objects.set(key, { size: 0, metadata: {} })
  }

  async copy(pairs: CopyPair[]) {
    for (const { from, to } of pairs)
      this.objects.set(to, structuredClone(this.objects.get(from)!))
  }

  async move(pairs: CopyPair[]) {
    await this.copy(pairs)
    await this.delete(pairs.map(pair => pair.from))
  }

  async delete(keys: string[]) {
    keys.forEach(key => this.objects.delete(key))
  }

  async setMetadata(key: string, metadata: Record<string, string>) {
    Object.assign(this.objects.get(key)!.metadata, metadata)
  }

  createUploadTicket = vi.fn(async ({ key }: UploadRequest): Promise<UploadTicket> => ({
    driver: 's3',
    key,
    url: `https://s3/${key}`,
    method: 'PUT',
    headers: {},
  }))

  async getDownloadUrl(key: string) {
    return `https://s3/${key}`
  }

  async getPreviewUrl(key: string) {
    return `https://s3/${key}`
  }
}

describe('netDiskManageService', () => {
  let storage: MemoryStorage
  let service: NetDiskManageService
  const userService = {
    getAccountInfo: vi.fn(),
  }

  beforeEach(() => {
    storage = new MemoryStorage()
    userService.getAccountInfo.mockReset()
    service = new NetDiskManageService(storage, userService as any)
  })

  const codeOf = (promise: Promise<unknown>) => promise.then(() => null, (e: BusinessException) => e.getErrorCode())

  it('lists sub-directories and files of the current directory, hiding its placeholder', async () => {
    storage.seed('docs/', 'docs/a.txt', 'docs/img/', 'docs/img/1.png', 'readme.md')

    const { list, marker } = await service.getFileList('docs/')

    expect(list.map(({ type, name }) => `${type}:${name}`)).toEqual(['dir:img', 'file:a.txt'])
    expect(marker).toBeNull()
  })

  it('searches across directories and reports where each hit lives', async () => {
    storage.seed('a/report/', 'a/b/report-2026.pdf', 'other.txt')

    const { list } = await service.getFileList('', '', 'report')

    expect(list.map(({ type, name, belongTo }) => `${type}:${belongTo}/${name}`).sort())
      .toEqual(['dir:a/report', 'file:a/b/report-2026.pdf'])
  })

  it('renames a directory without touching siblings that share its name as a prefix', async () => {
    storage.seed('a/', 'a/1.txt', 'ab/2.txt')

    await service.rename('', { type: 'dir', name: 'a' }, 'c')

    expect(storage.keys()).toEqual(['ab/2.txt', 'c/', 'c/1.txt'])
  })

  it('refuses to rename onto an existing name', async () => {
    storage.seed('a.txt', 'b.txt')
    expect(await codeOf(service.rename('', { type: 'file', name: 'a.txt' }, 'b.txt'))).toBe(1401)
  })

  it('copies files and directories with the copy suffix', async () => {
    storage.seed('src/a.txt', 'src/dir/', 'src/dir/x.txt', 'dst/')

    await service.copy([
      { type: 'file', name: 'a.txt' },
      { type: 'dir', name: 'dir' },
    ], 'src/', 'dst/')

    expect(storage.keys()).toEqual(expect.arrayContaining([
      'dst/a的副本.txt',
      'dst/dir的副本/',
      'dst/dir的副本/x.txt',
      'src/a.txt',
    ]))
  })

  it('moves directories with their content and keeps the name', async () => {
    storage.seed('src/dir/', 'src/dir/x.txt', 'dst/')

    await service.move([
      { type: 'dir', name: 'dir' },
    ], 'src/', 'dst/')

    expect(storage.keys()).toEqual(['dst/', 'dst/dir/', 'dst/dir/x.txt'])
  })

  it('rejects moving a directory into its own subtree', async () => {
    storage.seed('a/', 'a/b/')
    expect(await codeOf(service.move([
      { type: 'dir', name: 'a' },
    ], '', 'a/b/'))).toBe(1407)
  })

  it('rejects a move to the same directory', async () => {
    expect(await codeOf(service.move([
      { type: 'file', name: 'x' },
    ], 'a/', 'a/'))).toBe(1402)
  })

  it('deletes a directory subtree only', async () => {
    storage.seed('a/', 'a/1.txt', 'a/b/2.txt', 'ab.txt')

    await service.delete([
      { type: 'dir', name: 'a' },
    ], '')

    expect(storage.keys()).toEqual(['ab.txt'])
  })

  it('creates a directory once', async () => {
    await service.createDir('', 'new')
    expect(storage.keys()).toEqual(['new/'])
    expect(await codeOf(service.createDir('', 'new'))).toBe(1401)
  })

  it('treats a prefix without placeholder as an existing directory', async () => {
    storage.seed('implicit/file.txt')
    expect(await codeOf(service.createDir('', 'implicit'))).toBe(1401)
  })

  it('issues upload tickets only for new files within the size limit', async () => {
    storage.seed('exists.txt')
    const dto = {
      path: 'docs/',
      name: 'new.txt',
      size: 10,
      mimeType: 'text/plain',
    }

    expect(await codeOf(service.createUploadTicket({ ...dto, size: 11 * 1024 ** 2 }, 1))).toBe(1405)
    expect(await codeOf(service.createUploadTicket({ ...dto, path: '', name: 'exists.txt' }, 1))).toBe(1401)
    await service.createUploadTicket(dto, 7)

    expect(storage.createUploadTicket).toHaveBeenCalledWith({
      key: 'docs/new.txt',
      size: 10,
      mimeType: 'text/plain',
      uploaderId: 7,
    })
  })

  it('shows the uploader and mark in file details', async () => {
    storage.seed('a.txt')
    await storage.setMetadata('a.txt', { uploader: '1' })
    userService.getAccountInfo.mockResolvedValue({ username: 'admin' })

    await service.mark('a.txt', '', '重要')
    const detail = await service.getFileInfo('a.txt', '')

    expect(detail).toMatchObject({ uploader: 'admin', mark: '重要', fsize: 3 })
    expect(await codeOf(service.getFileInfo('missing.txt', ''))).toBe(1406)
  })

  it('shows an empty uploader when the user no longer exists', async () => {
    storage.seed('a.txt')
    await storage.setMetadata('a.txt', { uploader: '99' })
    userService.getAccountInfo.mockRejectedValue(new Error('not found'))

    expect((await service.getFileInfo('a.txt', '')).uploader).toBe('')
  })
})
