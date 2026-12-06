import { ApiProperty } from '@nestjs/swagger'
import { IsString, Matches, MaxLength, MinLength } from 'class-validator'

import { PASSWORD_FORMAT_MESSAGE, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '~/constants/password.constant'

export class PasswordUpdateDto {
  @ApiProperty({ description: '旧密码' })
  @IsString()
  @Matches(/^[\s\S]+$/)
  @MinLength(6)
  @MaxLength(20)
  oldPassword: string

  @ApiProperty({ description: '新密码' })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_FORMAT_MESSAGE })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  newPassword: string
}

export class UserPasswordDto {
  // @ApiProperty({ description: '管理员/用户ID' })
  // @IsEntityExist(UserEntity, { message: '用户不存在' })
  // @IsInt()
  // id: number

  @ApiProperty({ description: '更改后的密码' })
  @Matches(PASSWORD_PATTERN, { message: '密码格式不正确' })
  @MinLength(PASSWORD_MIN_LENGTH, { message: '密码格式不正确' })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: '密码格式不正确' })
  password: string
}

export class UserExistDto {
  @ApiProperty({ description: '登录账号' })
  @IsString()
  @Matches(/^[\w-]{4,16}$/)
  @MinLength(6)
  @MaxLength(20)
  username: string
}
