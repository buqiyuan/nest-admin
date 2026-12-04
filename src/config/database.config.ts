import { ConfigType, registerAs } from '@nestjs/config'
import { LoggerOptions } from 'typeorm'
import { MysqlDataSourceOptions } from 'typeorm/driver/mysql/MysqlDataSourceOptions'
import { z } from 'zod'

import { parseEnv, zEnvBoolean, zEnvInt, zEnvString } from '~/global/env'

export const dbRegToken = 'database'

/** DB_LOGGING 支持 true / false / all，或 JSON 数组如 ["error","warn"] */
function parseLoggerOptions(raw: string): LoggerOptions {
  const value = raw.trim()
  if (value === 'all')
    return 'all'
  try {
    const parsed = JSON.parse(value)
    if (typeof parsed === 'boolean' || Array.isArray(parsed))
      return parsed
  }
  catch {}
  return ['error']
}

export const databaseEnvSchema = z.object({
  DB_HOST: zEnvString('127.0.0.1'),
  DB_PORT: zEnvInt(3306),
  DB_USERNAME: zEnvString('root'),
  DB_PASSWORD: zEnvString(),
  DB_DATABASE: zEnvString('nest_admin'),
  DB_SYNCHRONIZE: zEnvBoolean(false),
  DB_LOGGING: zEnvString('["error"]').transform(parseLoggerOptions),
})

export function buildDataSourceOptions(source: Record<string, unknown> = process.env): MysqlDataSourceOptions {
  const env = parseEnv(databaseEnvSchema, source)
  return {
    type: 'mysql',
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    // 生产环境只允许通过迁移变更表结构，自动同步可能在部署时直接改动线上表
    synchronize: env.DB_SYNCHRONIZE && source.NODE_ENV !== 'production',
    logging: env.DB_LOGGING,
    entities: ['dist/modules/**/*.entity.js'],
    migrations: ['dist/migrations/*.js'],
    subscribers: ['dist/modules/**/*.subscriber.js'],
  }
}

export const DatabaseConfig = registerAs(dbRegToken, () => buildDataSourceOptions())

export type IDatabaseConfig = ConfigType<typeof DatabaseConfig>
