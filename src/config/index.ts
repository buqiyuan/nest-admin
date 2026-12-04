import { parseEnv } from '~/global/env'

import { AppConfig, appEnvSchema, appRegToken, IAppConfig } from './app.config'
import { DatabaseConfig, databaseEnvSchema, dbRegToken, IDatabaseConfig } from './database.config'
import { IMailerConfig, MailerConfig, mailerEnvSchema, mailerRegToken } from './mailer.config'
import { IOssConfig, OssConfig, ossEnvSchema, ossRegToken } from './oss.config'
import { IRedisConfig, RedisConfig, redisEnvSchema, redisRegToken } from './redis.config'
import { ISecurityConfig, SecurityConfig, securityEnvSchema, securityRegToken } from './security.config'
import { ISwaggerConfig, SwaggerConfig, swaggerEnvSchema, swaggerRegToken } from './swagger.config'

export * from './app.config'
export * from './database.config'
export * from './mailer.config'
export * from './oss.config'
export * from './redis.config'
export * from './security.config'
export * from './swagger.config'

export interface AllConfigType {
  [appRegToken]: IAppConfig
  [dbRegToken]: IDatabaseConfig
  [mailerRegToken]: IMailerConfig
  [redisRegToken]: IRedisConfig
  [securityRegToken]: ISecurityConfig
  [swaggerRegToken]: ISwaggerConfig
  [ossRegToken]: IOssConfig
}

export type ConfigKeyPaths = RecordNamePaths<AllConfigType>

const envSchema = appEnvSchema
  .extend(databaseEnvSchema.shape)
  .extend(mailerEnvSchema.shape)
  .extend(ossEnvSchema.shape)
  .extend(redisEnvSchema.shape)
  .extend(securityEnvSchema.shape)
  .extend(swaggerEnvSchema.shape)

/**
 * ConfigModule 启动时的整体校验：任何变量非法都在启动阶段一次性报出，而不是等到首次使用时才失败。
 * 返回原始字符串，各配置工厂再按自己的 schema 转换。
 */
export function validateEnv(config: Record<string, unknown>) {
  parseEnv(envSchema, config)
  return config
}

export default {
  AppConfig,
  DatabaseConfig,
  MailerConfig,
  OssConfig,
  RedisConfig,
  SecurityConfig,
  SwaggerConfig,
}
