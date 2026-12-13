import { ConfigType, registerAs } from '@nestjs/config'
import { DataSourceOptions, LoggerOptions } from 'typeorm'
import { z } from 'zod'

import { parseEnv, zEnvBoolean, zEnvInt, zEnvString } from '~/global/env'

export const dbRegToken = 'database'

/** 支持的数据库驱动。实体只能用两边都有的列类型，迁移按驱动分目录存放（src/migrations/<type>） */
export const DATABASE_TYPES = ['mysql', 'postgres'] as const
export type DatabaseType = (typeof DATABASE_TYPES)[number]

const DEFAULT_PORTS: Record<DatabaseType, number> = {
  mysql: 3306,
  postgres: 5432,
}

const DEFAULT_USERNAMES: Record<DatabaseType, string> = {
  mysql: 'root',
  postgres: 'postgres',
}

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
  DB_TYPE: z.preprocess(
    value => typeof value === 'string'
      ? value.trim().toLowerCase() || undefined
      : value,
    z.enum(DATABASE_TYPES).default('mysql'),
  ),
  DB_HOST: zEnvString('127.0.0.1'),
  // 端口、用户名的默认值随 DB_TYPE 变化，这里先留空
  DB_PORT: zEnvInt(0),
  DB_USERNAME: zEnvString(),
  DB_PASSWORD: zEnvString(),
  DB_DATABASE: zEnvString('nest_admin'),
  DB_SYNCHRONIZE: zEnvBoolean(false),
  DB_LOGGING: zEnvString('["error"]').transform(parseLoggerOptions),
  /**
   * 仅 MySQL：允许在非 TLS 连接上向服务端获取 RSA 公钥（MySQL 8 默认的 caching_sha2_password 认证需要）。
   * mysql2 3.25 起默认关闭，因为网络路径上的中间人可以借此拿到密码。
   * 只在数据库与应用处于可信内网（如同一个 docker 网络）时开启；公网连接请改用 TLS。
   */
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: zEnvBoolean(false),
})

export function buildDataSourceOptions(source: Record<string, unknown> = process.env): DataSourceOptions {
  const env = parseEnv(databaseEnvSchema, source)
  const type = env.DB_TYPE
  const common = {
    host: env.DB_HOST,
    port: env.DB_PORT || DEFAULT_PORTS[type],
    username: env.DB_USERNAME || DEFAULT_USERNAMES[type],
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    // 生产环境只允许通过迁移变更表结构，自动同步可能在部署时直接改动线上表
    synchronize: env.DB_SYNCHRONIZE && source.NODE_ENV !== 'production',
    logging: env.DB_LOGGING,
    entities: ['dist/modules/**/*.entity.js'],
    // 两种数据库的建表语句、初始数据互不通用，各自维护一套迁移历史
    migrations: [`dist/migrations/${type}/*.js`],
    subscribers: ['dist/modules/**/*.subscriber.js'],
  }

  if (type === 'postgres') {
    // uuid 主键默认值用 gen_random_uuid()，PostgreSQL 13+ 内置，不依赖需要超级用户安装的 uuid-ossp 扩展
    return { type, ...common, uuidExtension: 'pgcrypto' }
  }
  return {
    type,
    ...common,
    // extra 会原样合并进 mysql2 的连接配置
    ...(env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL && {
      extra: { allowPublicKeyRetrieval: true },
    }),
  }
}

export const DatabaseConfig = registerAs(dbRegToken, () => buildDataSourceOptions())

export type IDatabaseConfig = ConfigType<typeof DatabaseConfig>
