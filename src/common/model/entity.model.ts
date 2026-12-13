import { ApiProperty } from '@nestjs/swagger'

import { CommonEntity, CompleteEntity } from '~/common/entity/common.entity'

/**
 * 响应模型的公共字段。接口返回响应模型而不是实体：表结构调整或更换 ORM 时，接口契约不会跟着变化。
 */
export class BaseInfo {
  @ApiProperty({ description: '编号' })
  id: number

  @ApiProperty({ description: '创建时间' })
  createdAt: Date

  @ApiProperty({ description: '更新时间' })
  updatedAt: Date
}

/** 带操作人信息的响应模型，对应继承 CompleteEntity 的实体 */
export class AuditedInfo extends BaseInfo {
  @ApiProperty({ description: '创建者用户名', nullable: true, type: String })
  creator: string | null

  @ApiProperty({ description: '更新者用户名', nullable: true, type: String })
  updater: string | null
}

/** 关联对象的精简引用：列表里只需要展示名称和跳转，不把整个关联实体（及其关联）暴露出去 */
export class NamedRef {
  @ApiProperty({ description: '编号' })
  id: number

  @ApiProperty({ description: '名称' })
  name: string
}

export function toNamedRef(entity: { id: number, name: string }): NamedRef {
  return { id: entity.id, name: entity.name }
}

export function toBaseInfo(entity: CommonEntity): BaseInfo {
  return { id: entity.id, createdAt: entity.createdAt, updatedAt: entity.updatedAt }
}

export function toAuditedInfo(entity: CompleteEntity): AuditedInfo {
  // creator / updater 是虚拟列，只有经 find / QueryBuilder 查询时才会带出
  return {
    ...toBaseInfo(entity),
    creator: entity.creator ?? null,
    updater: entity.updater ?? null,
  }
}
