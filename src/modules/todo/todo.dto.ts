import { ApiProperty, PartialType } from '@nestjs/swagger'
import { IsString } from 'class-validator'

import { PagerDto } from '~/common/dto/pager.dto'

export class TodoDto {
  @ApiProperty({ description: '名称' })
  @IsString()
  value: string
}

export class TodoUpdateDto extends PartialType(TodoDto) {}

/** 列表只按分页查询，不支持按内容过滤 */
export class TodoQueryDto extends PagerDto {}
