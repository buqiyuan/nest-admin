import { ApiProperty, OmitType, PartialType, PickType } from '@nestjs/swagger'
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator'

import { PASSWORD_FORMAT_MESSAGE, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '~/constants/password.constant'
import { MenuItemInfo } from '~/modules/system/menu/menu.model'

export class AccountUpdateDto {
  @ApiProperty({ description: '用户呢称' })
  @IsString()
  @IsOptional()
  nickname: string

  @ApiProperty({ description: '用户邮箱' })
  @IsOptional()
  @IsEmail()
  email: string

  @ApiProperty({ description: '用户QQ' })
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/)
  @MinLength(5)
  @MaxLength(11)
  qq: string

  @ApiProperty({ description: '用户手机号' })
  @IsOptional()
  @IsString()
  phone: string

  @ApiProperty({ description: '用户头像' })
  @IsOptional()
  @IsString()
  avatar: string

  @ApiProperty({ description: '用户备注' })
  @IsOptional()
  @IsString()
  remark: string
}

export class ResetPasswordDto {
  @ApiProperty({ description: '临时token', example: 'uuid' })
  @IsString()
  accessToken: string

  @ApiProperty({ description: '密码', example: 'a123456' })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_FORMAT_MESSAGE })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  password: string
}

export class MenuMeta extends PartialType(OmitType(MenuItemInfo, [
  'parentId',
  'pid',
  'createdAt',
  'updatedAt',
  'creator',
  'updater',
  'id',
  'path',
  'name',
  'children',
] as const)) {
  title: string
}
export class AccountMenus extends PickType(MenuItemInfo, ['id', 'path', 'name', 'component'] as const) {
  meta: MenuMeta
}
