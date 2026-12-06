import { Body, Controller, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { ApiResult } from '~/common/decorators/api-result.decorator'
import { Ip } from '~/common/decorators/http.decorator'

import { UserService } from '../user/user.service'

import { AuthService } from './auth.service'
import { Public } from './decorators/public.decorator'
import { LoginDto, RefreshTokenDto, RegisterDto } from './dto/auth.dto'
import { LoginToken } from './models/auth.model'
import { CaptchaService } from './services/captcha.service'

@ApiTags('Auth - 认证模块')
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private userService: UserService,
    private captchaService: CaptchaService,
  ) {}

  @Post('login')
  @ApiOperation({ summary: '登录' })
  @ApiResult({ type: LoginToken })
  async login(@Body() dto: LoginDto, @Ip()ip: string, @Headers('user-agent')ua: string): Promise<LoginToken> {
    // 验证码先校验，而且是取出即删。密码错了也不能拿同一张图继续试。
    await this.captchaService.checkImgCaptcha(dto.captchaId, dto.verifyCode)
    return this.authService.login(
      dto.username,
      dto.password,
      ip,
      ua,
    )
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '刷新访问令牌',
    description: '无需登录，也不要求当前 access token 仍然有效。提交 refreshToken，校验签名、入库记录、过期时间、用户状态和密码版本后轮换新的 token 与 refreshToken。旧 refreshToken 立即失效，重复使用会被拒绝。',
  })
  @ApiResult({ type: LoginToken })
  async refresh(@Body() dto: RefreshTokenDto): Promise<LoginToken> {
    return this.authService.refresh(dto.refreshToken)
  }

  @Post('register')
  @ApiOperation({ summary: '注册' })
  async register(@Body() dto: RegisterDto): Promise<void> {
    await this.userService.register(dto)
  }
}
