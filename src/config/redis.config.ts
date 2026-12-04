import { ConfigType, registerAs } from '@nestjs/config'
import { z } from 'zod'

import { parseEnv, zEnvInt, zEnvString } from '~/global/env'

export const redisRegToken = 'redis'

export const redisEnvSchema = z.object({
  REDIS_HOST: zEnvString('127.0.0.1'),
  REDIS_PORT: zEnvInt(6379),
  REDIS_PASSWORD: zEnvString(),
  REDIS_DB: zEnvInt(0),
})

export const RedisConfig = registerAs(redisRegToken, () => {
  const env = parseEnv(redisEnvSchema)
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    db: env.REDIS_DB,
  }
})

export type IRedisConfig = ConfigType<typeof RedisConfig>
