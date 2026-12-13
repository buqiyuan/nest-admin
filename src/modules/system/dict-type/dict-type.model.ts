import { ApiProperty } from '@nestjs/swagger'

import { AuditedInfo, toAuditedInfo } from '~/common/model/entity.model'

import { DictTypeEntity } from './dict-type.entity'

export class DictTypeInfo extends AuditedInfo {
  @ApiProperty({ description: '字典名称' })
  name: string

  @ApiProperty({ description: '字典编码' })
  code: string

  @ApiProperty({ description: '状态：1启用，0禁用' })
  status: number

  @ApiProperty({ description: '备注' })
  remark: string

  static from(entity: DictTypeEntity): DictTypeInfo {
    return {
      ...toAuditedInfo(entity),
      name: entity.name,
      code: entity.code,
      status: entity.status,
      remark: entity.remark,
    }
  }
}
