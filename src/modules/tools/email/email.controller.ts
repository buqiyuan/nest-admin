import { Body, Controller, Post } from '@nestjs/common'

import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { ApiSecurityAuth } from '~/common/decorators/swagger.decorator'
import { definePermission, Perm } from '~/modules/auth/decorators/permission.decorator'
import { MailerService } from '~/shared/mailer/mailer.service'

import { EmailSendDto } from './email.dto'

export const permissions = definePermission('tools:email', {
  SEND: 'send',
} as const)

@ApiTags('System - 邮箱模块')
@ApiSecurityAuth()
@Controller('email')
export class EmailController {
  constructor(private emailService: MailerService) {}

  @ApiOperation({ summary: '发送邮件' })
  @Post('send')
  // 以系统邮箱发送任意 HTML 内容，必须授权后才能调用
  @Perm(permissions.SEND)
  async send(@Body() dto: EmailSendDto): Promise<void> {
    const { to, subject, content } = dto
    await this.emailService.send(to, subject, content, 'html')
  }
}
