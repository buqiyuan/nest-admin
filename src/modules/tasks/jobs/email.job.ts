import { BadRequestException, Injectable, Logger } from '@nestjs/common'

import { MailerService } from '~/shared/mailer/mailer.service'

import { Mission } from '../mission.decorator'

export interface EmailJobConfig {
  to: string
  subject: string
  content: string
}

/**
 * 发送邮件的任务
 */
@Injectable()
@Mission()
export class EmailJob {
  private readonly logger = new Logger(EmailJob.name)

  constructor(private readonly emailService: MailerService) {}

  async send(config: EmailJobConfig): Promise<void> {
    if (!config?.to)
      throw new BadRequestException('Email send job param is empty')

    const { to, subject, content } = config
    const result = await this.emailService.send(to, subject, content)
    this.logger.log(`邮件已发送：${to} ${result?.messageId ?? ''}`)
  }
}
