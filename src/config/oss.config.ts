import { ConfigType, registerAs } from '@nestjs/config'
import * as qiniu from 'qiniu'
import { z } from 'zod'

import { parseEnv, zEnvBoolean, zEnvString } from '~/global/env'

export const ossRegToken = 'oss'

/** 网盘使用的对象存储驱动：qiniu 为七牛云；s3 兼容 AWS S3、MinIO、Cloudflare R2、阿里云 OSS、腾讯云 COS 等 */
export const STORAGE_DRIVERS = ['qiniu', 's3'] as const
export type StorageDriver = (typeof STORAGE_DRIVERS)[number]

const zones = {
  Zone_as0: qiniu.zone.Zone_as0,
  Zone_na0: qiniu.zone.Zone_na0,
  Zone_z0: qiniu.zone.Zone_z0,
  Zone_z1: qiniu.zone.Zone_z1,
  Zone_z2: qiniu.zone.Zone_z2,
}

export const ossEnvSchema = z.object({
  STORAGE_DRIVER: z.preprocess(
    value => typeof value === 'string'
      ? value.trim().toLowerCase() || undefined
      : value,
    z.enum(STORAGE_DRIVERS).default('qiniu'),
  ),

  OSS_ACCESSKEY: zEnvString(),
  OSS_SECRETKEY: zEnvString(),
  OSS_DOMAIN: zEnvString(),
  OSS_BUCKET: zEnvString(),
  OSS_ZONE: z.enum(Object.keys(zones) as [keyof typeof zones]).default('Zone_z2'),
  OSS_ACCESS_TYPE: z.enum(['public', 'private']).default('public'),

  /** 服务端访问 S3 的地址；使用 AWS S3 时留空 */
  S3_ENDPOINT: zEnvString(),
  /** 浏览器访问 S3 的地址，用于签发上传 / 下载链接；服务端与浏览器访问地址相同时留空 */
  S3_PUBLIC_ENDPOINT: zEnvString(),
  S3_REGION: zEnvString('us-east-1'),
  S3_BUCKET: zEnvString(),
  S3_ACCESS_KEY_ID: zEnvString(),
  S3_SECRET_ACCESS_KEY: zEnvString(),
  /** MinIO 等自建服务通常需要路径风格（http://host/bucket/key） */
  S3_FORCE_PATH_STYLE: zEnvBoolean(false),
})

export function buildOssConfig(source: Record<string, unknown> = process.env) {
  const env = parseEnv(ossEnvSchema, source)
  return {
    driver: env.STORAGE_DRIVER,
    qiniu: {
      accessKey: env.OSS_ACCESSKEY,
      secretKey: env.OSS_SECRETKEY,
      domain: env.OSS_DOMAIN,
      bucket: env.OSS_BUCKET,
      zone: zones[env.OSS_ZONE],
      access: env.OSS_ACCESS_TYPE,
    },
    s3: {
      endpoint: env.S3_ENDPOINT || undefined,
      publicEndpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT || undefined,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    },
  }
}

export const OssConfig = registerAs(ossRegToken, () => buildOssConfig())

export type IOssConfig = ConfigType<typeof OssConfig>
