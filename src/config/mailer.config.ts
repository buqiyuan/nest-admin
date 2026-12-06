import { ConfigType, registerAs } from '@nestjs/config'
import { z } from 'zod'

import { parseEnv, zEnvInt, zEnvString } from '~/global/env'

export const mailerRegToken = 'mailer'

export const mailerEnvSchema = z.object({
  SMTP_HOST: zEnvString(),
  SMTP_PORT: zEnvInt(465),
  SMTP_USER: zEnvString(),
  SMTP_PASS: zEnvString(),
})

export const MailerConfig = registerAs(mailerRegToken, () => {
  const env = parseEnv(mailerEnvSchema)
  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // 465 从连接建立就开始 TLS。ignoreTLS 避免再发一轮 STARTTLS。
    ignoreTLS: true,
    secure: true,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  }
})

export type IMailerConfig = ConfigType<typeof MailerConfig>
