import { Body, Controller, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { Throttle } from '@nestjs/throttler'

import { Ip } from '~/common/decorators/http.decorator'

import { MailerService } from '~/shared/mailer/mailer.service'

import { Public } from '../decorators/public.decorator'

import { SendEmailCodeDto } from '../dto/captcha.dto'

@ApiTags('Auth - 认证模块')
@Controller('auth/email')
export class EmailController {
  constructor(private mailerService: MailerService) {}

  @Post('send')
  @ApiOperation({ summary: '发送邮箱验证码' })
  @Public()
  @Throttle({
    default: { limit: 2, ttl: 600000 },
  })
  async sendEmailCode(
    @Body() dto: SendEmailCodeDto,
    @Ip() ip: string,
  ): Promise<void> {
    // await this.authService.checkImgCaptcha(dto.captchaId, dto.verifyCode);
    const { email } = dto

    await this.mailerService.checkLimit(email, ip)
    const { code } = await this.mailerService.sendVerificationCode(email)
    // 信发出去之后才落 Redis。SMTP 失败就不会占掉当日额度，也不会留下一个用户根本没收到的验证码。
    await this.mailerService.log(email, code, ip)
  }
}
