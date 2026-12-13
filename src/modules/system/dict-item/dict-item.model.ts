import { ApiProperty } from '@nestjs/swagger'

import { AuditedInfo, toAuditedInfo } from '~/common/model/entity.model'

import { DictItemEntity } from './dict-item.entity'

export class DictItemInfo extends AuditedInfo {
  @ApiProperty({ description: '字典项键名' })
  label: string

  @ApiProperty({ description: '字典项值' })
  value: string

  @ApiProperty({ description: '排序' })
  orderNo: number

  @ApiProperty({ description: '状态：1启用，0禁用' })
  status: number

  @ApiProperty({ description: '备注' })
  remark: string

  static from(entity: DictItemEntity): DictItemInfo {
    return {
      ...toAuditedInfo(entity),
      label: entity.label,
      value: entity.value,
      orderNo: entity.orderNo,
      status: entity.status,
      remark: entity.remark,
    }
  }
}
