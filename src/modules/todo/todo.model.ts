import { ApiProperty } from '@nestjs/swagger'

import { BaseInfo, toBaseInfo } from '~/common/model/entity.model'

import { TodoEntity } from './todo.entity'

export class TodoInfo extends BaseInfo {
  @ApiProperty({ description: '内容' })
  value: string

  @ApiProperty({ description: '是否完成' })
  status: boolean

  static from(entity: TodoEntity): TodoInfo {
    return {
      ...toBaseInfo(entity),
      value: entity.value,
      status: entity.status,
    }
  }
}
