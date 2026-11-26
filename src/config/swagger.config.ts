import { ConfigType, registerAs } from '@nestjs/config'
import { z } from 'zod'

import { parseEnv, zEnvBoolean, zEnvString } from '~/global/env'

export const swaggerRegToken = 'swagger'

export const swaggerEnvSchema = z.object({
  SWAGGER_ENABLE: zEnvBoolean(false),
  SWAGGER_PATH: zEnvString('api-docs'),
  SWAGGER_SERVER_URL: zEnvString(),
  APP_BASE_URL: zEnvString(),
})

export const SwaggerConfig = registerAs(swaggerRegToken, () => {
  const env = parseEnv(swaggerEnvSchema)
  return {
    enable: env.SWAGGER_ENABLE,
    path: env.SWAGGER_PATH,
    serverUrl: env.SWAGGER_SERVER_URL || env.APP_BASE_URL,
  }
})

export type ISwaggerConfig = ConfigType<typeof SwaggerConfig>
