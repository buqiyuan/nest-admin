import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Between, In, Repository } from 'typeorm'
import { paginateRaw } from '~/helper/paginate'

import { PaginationTypeEnum } from '~/helper/paginate/interface'
import { Pagination } from '~/helper/paginate/pagination'
import { Storage } from '~/modules/tools/storage/storage.entity'
import { containing } from '~/shared/database/query.util'
import { deleteFile } from '~/utils'

import { StorageCreateDto, StoragePageDto } from './storage.dto'
import { StorageInfo } from './storage.model'

/** getRawMany 的一行：列名是「别名_列名」 */
interface StorageRow {
  storage_id: number
  storage_name: string
  storage_ext_name: string
  storage_path: string
  storage_type: string
  storage_size: string
  storage_created_at: string
  user_username: string
}

@Injectable()
export class StorageService {
  constructor(
    @InjectRepository(Storage)
    private storageRepository: Repository<Storage>,
  ) {}

  async create(dto: StorageCreateDto, userId: number): Promise<void> {
    await this.storageRepository.save({
      ...dto,
      userId,
    })
  }

  /**
   * 删除文件
   */
  async delete(fileIds: number[]): Promise<void> {
    const items = await this.storageRepository.findBy({
      id: In(fileIds),
    })
    await this.storageRepository.delete(fileIds)

    items.forEach((el) => {
      deleteFile(el.path)
    })
  }

  async list({
    page,
    pageSize,
    name,
    type,
    size,
    extName,
    time,
    username,
  }: StoragePageDto): Promise<Pagination<StorageInfo>> {
    const queryBuilder = this.storageRepository
      .createQueryBuilder('storage')
      .leftJoinAndSelect('sys_user', 'user', 'storage.user_id = user.id')
      .where({
        ...(name && {
          name: containing(name),
        }),
        ...(type && { type }),
        ...(extName && { extName }),
        ...(size && {
          size: Between(size[0], size[1]),
        }),
        ...(time && {
          createdAt: Between(time[0], time[1]),
        }),
      })
      .orderBy('storage.created_at', 'DESC')

    // 按上传者过滤；用户不存在时应返回空结果，而不是忽略该条件
    if (username)
      queryBuilder.andWhere('user.username = :username', { username })

    // sys_user 是手写 join，不是实体关系。take/skip 的去重子查询对不上，只能用 LIMIT/OFFSET。
    const rows = await paginateRaw<StorageRow>(queryBuilder, {
      page,
      pageSize,
      paginationType: PaginationTypeEnum.LIMIT_AND_OFFSET,
    })
    return rows.map(row => ({
      id: row.storage_id,
      name: row.storage_name,
      extName: row.storage_ext_name,
      path: row.storage_path,
      type: row.storage_type,
      size: row.storage_size,
      createdAt: row.storage_created_at,
      username: row.user_username,
    }))
  }

  async count(): Promise<number> {
    return this.storageRepository.count()
  }
}
