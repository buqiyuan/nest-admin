import { ApiProperty } from '@nestjs/swagger'

import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator'

import { PASSWORD_FORMAT_MESSAGE, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '~/constants/password.constant'

export class LoginDto {
  @ApiProperty({ description: '手机号/邮箱' })
  @IsString()
  @MinLength(4)
  username: string

  @ApiProperty({ description: '密码', example: 'a123456' })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_FORMAT_MESSAGE })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  // 放在最下面，超长密码先被长度拦住，不会进入格式校验
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  password: string

  @ApiProperty({ description: '验证码标识' })
  @IsString()
  captchaId: string

  @ApiProperty({ description: '用户输入的验证码' })
  @IsString()
  @MinLength(4)
  @MaxLength(4)
  verifyCode: string
}

export class RefreshTokenDto {
  @ApiProperty({
    description: '登录接口返回的 refreshToken。访问令牌过期后只提交这一项即可，不需要再带 Authorization',
  })
  // 校验按装饰器从下往上执行，所以「不能为空」放在最下面，缺字段时先返回这一句
  @MaxLength(2000, { message: 'refreshToken 长度不能超过 2000' })
  @IsString({ message: 'refreshToken 必须是字符串' })
  @IsNotEmpty({ message: 'refreshToken 不能为空' })
  refreshToken: string
}

export class RegisterDto {
  @ApiProperty({ description: '账号' })
  @IsString()
  username: string

  @ApiProperty({ description: '密码' })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_FORMAT_MESSAGE })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_FORMAT_MESSAGE })
  password: string

  @ApiProperty({
    description: '语言',
    examples: ['EN', 'ZH'],
  })
  @IsString()
  lang: string
}
