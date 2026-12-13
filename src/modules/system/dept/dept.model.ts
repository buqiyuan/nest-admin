import { ApiProperty } from '@nestjs/swagger'

import { AuditedInfo, toAuditedInfo } from '~/common/model/entity.model'

import { DeptEntity } from './dept.entity'

export class DeptInfo extends AuditedInfo {
  @ApiProperty({ description: '部门名称' })
  name: string

  @ApiProperty({ description: '排序' })
  orderNo: number

  @ApiProperty({ description: '上级部门编号，顶级部门为 null', nullable: true, type: Number })
  parentId: number | null

  @ApiProperty({
    description: '下级部门；没有下级时不返回该字段',
    type: () => [DeptInfo],
    required: false,
  })
  children?: DeptInfo[]

  /**
   * @param entity 部门实体，children 会递归转换
   * @param parentId 树形查询时子节点不会加载 parent 关联，由上层节点传入自身 id
   */
  static from(entity: DeptEntity, parentId: number | null = entity.parent?.id ?? null): DeptInfo {
    return {
      ...toAuditedInfo(entity),
      name: entity.name,
      orderNo: entity.orderNo,
      parentId,
      ...(entity.children?.length && {
        children: entity.children.map(child => DeptInfo.from(child, entity.id)),
      }),
    }
  }
}
