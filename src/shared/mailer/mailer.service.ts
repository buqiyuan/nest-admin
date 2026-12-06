import type { IAppConfig } from '~/config'

import { MailerService as NestMailerService } from '@nestjs-modules/mailer'
import { Inject, Injectable, Logger } from '@nestjs/common'

import dayjs from 'dayjs'

import Redis from 'ioredis'
import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { AppConfig } from '~/config'
import { ErrorEnum } from '~/constants/error-code.constant'
import { generateRandomValue } from '~/utils'

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name)

  constructor(
    @Inject(AppConfig.KEY) private appConfig: IAppConfig,
    @InjectRedis() private redis: Redis,
    private mailerService: NestMailerService,
  ) {}

  async log(to: string, code: string, ip: string) {
    const now = dayjs()
    // 日计数的过期时间每次都收到「今天结束」，不是从第一次发送起算 24 小时。
    // 跨日临界差 0 秒时，EXPIRE 0 会把 key 立刻删掉，所以至少留 1 秒。
    const remainSecondsOfDay = Math.max(now.endOf('day').diff(now, 'second'), 1)

    await this.redis
      .multi()
      .set(`captcha:${to}`, code, 'EX', 60 * 5)
      .set(`ip:${ip}:send:limit`, 1, 'EX', 60)
      .set(`captcha:${to}:limit`, 1, 'EX', 60)
      .incr(`captcha:${to}:limit-day`)
      .expire(`captcha:${to}:limit-day`, remainSecondsOfDay)
      .incr(`ip:${ip}:send:limit-day`)
      .expire(`ip:${ip}:send:limit-day`, remainSecondsOfDay)
      .exec()
  }

  async checkCode(to: string, code: string) {
    const ret = await this.redis.get(`captcha:${to}`)
    if (ret !== code)
      throw new BusinessException(ErrorEnum.INVALID_VERIFICATION_CODE)

    // 只在对上之后删除。填错不消耗验证码，过期前还可以再试；对上一次就不能再用。
    // 图片验证码相反，取出即删，猜错也作废。两边不要合成同一种写法。
    await this.redis.del(`captcha:${to}`)
  }

  async checkLimit(to: string, ip: string) {
    const LIMIT_PER_DAY = 5

    // 同一 IP、同一邮箱 1 分钟内只能发送 1 条
    const [ipLimit, limit, countOfDay, ipCountOfDay] = await this.redis.mget(
      `ip:${ip}:send:limit`,
      `captcha:${to}:limit`,
      `captcha:${to}:limit-day`,
      `ip:${ip}:send:limit-day`,
    )
    if (ipLimit || limit)
      throw new BusinessException(ErrorEnum.TOO_MANY_REQUESTS)

    // 1 天内一个邮箱最多接收 5 条，一个 IP 最多发送 5 条
    if (Number(countOfDay ?? 0) >= LIMIT_PER_DAY || Number(ipCountOfDay ?? 0) >= LIMIT_PER_DAY)
      throw new BusinessException(ErrorEnum.MAXIMUM_FIVE_VERIFICATION_CODES_PER_DAY)
  }

  async send(
    to: string,
    subject: string,
    content: string,
    type: 'text' | 'html' = 'text',
  ): Promise<any> {
    if (type === 'text') {
      return this.mailerService.sendMail({
        to,
        subject,
        text: content,
      })
    }
    else {
      return this.mailerService.sendMail({
        to,
        subject,
        html: content,
      })
    }
  }

  async sendVerificationCode(to: string, code = generateRandomValue(4, '1234567890')) {
    const subject = `[${this.appConfig.name}] 验证码`

    try {
      await this.mailerService.sendMail({
        to,
        subject,
        template: './verification-code-zh',
        context: {
          code,
        },
      })
    }
    catch (error) {
      this.logger.error(`验证码邮件发送失败：${to}`, error)
      throw new BusinessException(ErrorEnum.VERIFICATION_CODE_SEND_FAILED)
    }

    return {
      to,
      code,
    }
  }
}
