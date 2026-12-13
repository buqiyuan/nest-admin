import { ApiProperty } from '@nestjs/swagger'

import { BaseInfo, toBaseInfo } from '~/common/model/entity.model'

import { ParamConfigEntity } from './param-config.entity'

export class ParamConfigInfo extends BaseInfo {
  @ApiProperty({ description: '配置名' })
  name: string

  @ApiProperty({ description: '配置键名' })
  key: string

  @ApiProperty({ description: '配置值' })
  value: string

  @ApiProperty({ description: '配置描述' })
  remark: string

  static from(entity: ParamConfigEntity): ParamConfigInfo {
    return {
      ...toBaseInfo(entity),
      name: entity.name,
      key: entity.key,
      value: entity.value,
      remark: entity.remark,
    }
  }
}
