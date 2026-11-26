import { ConfigType, registerAs } from '@nestjs/config'
import * as qiniu from 'qiniu'
import { z } from 'zod'

import { parseEnv, zEnvString } from '~/global/env'

export const ossRegToken = 'oss'

const zones = {
  Zone_as0: qiniu.zone.Zone_as0,
  Zone_na0: qiniu.zone.Zone_na0,
  Zone_z0: qiniu.zone.Zone_z0,
  Zone_z1: qiniu.zone.Zone_z1,
  Zone_z2: qiniu.zone.Zone_z2,
}

export const ossEnvSchema = z.object({
  OSS_ACCESSKEY: zEnvString(),
  OSS_SECRETKEY: zEnvString(),
  OSS_DOMAIN: zEnvString(),
  OSS_BUCKET: zEnvString(),
  OSS_ZONE: z.enum(Object.keys(zones) as [keyof typeof zones]).default('Zone_z2'),
  OSS_ACCESS_TYPE: z.enum(['public', 'private']).default('public'),
})

export const OssConfig = registerAs(ossRegToken, () => {
  const env = parseEnv(ossEnvSchema)
  return {
    accessKey: env.OSS_ACCESSKEY,
    secretKey: env.OSS_SECRETKEY,
    domain: env.OSS_DOMAIN,
    bucket: env.OSS_BUCKET,
    zone: zones[env.OSS_ZONE],
    access: env.OSS_ACCESS_TYPE,
  }
})

export type IOssConfig = ConfigType<typeof OssConfig>
