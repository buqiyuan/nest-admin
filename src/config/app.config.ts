import { ConfigType, registerAs } from '@nestjs/config'
import { z } from 'zod'

import { parseEnv, zEnvBoolean, zEnvInt, zEnvString } from '~/global/env'

export const appRegToken = 'app'

export const appEnvSchema = z.object({
  APP_NAME: zEnvString('Nest Admin'),
  APP_PORT: zEnvInt(7001),
  APP_BASE_URL: zEnvString(),
  APP_LOCALE: zEnvString('zh-CN'),
  GLOBAL_PREFIX: zEnvString('api'),
  MULTI_DEVICE_LOGIN: zEnvBoolean(true),
  /** 允许跨域的来源，逗号分隔；`*` 表示任意来源（此时不允许携带 Cookie） */
  CORS_ORIGIN: zEnvString('*'),
  LOGGER_LEVEL: z.enum([
    'fatal',
    'error',
    'warn',
    'info',
    'debug',
    'trace',
    'verbose',
    'silent',
  ]).default('info'),
  /** 日志文件保留天数，0 表示只输出到标准输出 */
  LOGGER_MAX_FILES: zEnvInt(0),
})

export const AppConfig = registerAs(appRegToken, () => {
  const env = parseEnv(appEnvSchema)
  return {
    name: env.APP_NAME,
    port: env.APP_PORT,
    baseUrl: env.APP_BASE_URL,
    globalPrefix: env.GLOBAL_PREFIX,
    locale: env.APP_LOCALE,
    /** 是否允许多端登录 */
    multiDeviceLogin: env.MULTI_DEVICE_LOGIN,
    corsOrigins: env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean),
    logger: {
      // Nest 的 verbose 与 pino 的 trace 等价
      level: env.LOGGER_LEVEL === 'verbose'
        ? 'trace'
        : env.LOGGER_LEVEL,
      maxFiles: env.LOGGER_MAX_FILES,
    },
  }
})

export type IAppConfig = ConfigType<typeof AppConfig>

/**
 * 无需登录即可访问的路由（含全局前缀）。
 * 刷新令牌与登录一样放行：访问令牌过期后仍要能换新令牌，演示模式也不能把这次 POST 当成写操作拦下。
 */
export function getRouterWhiteList(globalPrefix: string): string[] {
  const prefix = globalPrefix
    ? `/${globalPrefix}`
    : ''
  return [
    `${prefix}/auth/captcha/img`,
    `${prefix}/auth/login`,
    `${prefix}/auth/refresh`,
  ]
}
