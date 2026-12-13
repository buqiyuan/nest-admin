import { describe, expect, it } from 'vitest'

import { buildOssConfig } from './oss.config'

describe('buildOssConfig', () => {
  it('keeps qiniu as the default driver so existing deployments work unchanged', () => {
    expect(buildOssConfig({}).driver).toBe('qiniu')
  })

  it('signs browser URLs with the public endpoint and falls back to the server endpoint', () => {
    const base = {
      STORAGE_DRIVER: ' S3 ',
      S3_ENDPOINT: 'http://minio:9000',
      S3_BUCKET: 'netdisk',
      S3_FORCE_PATH_STYLE: 'true',
    }

    expect(buildOssConfig(base)).toMatchObject({
      driver: 's3',
      s3: {
        endpoint: 'http://minio:9000',
        publicEndpoint: 'http://minio:9000',
        bucket: 'netdisk',
        forcePathStyle: true,
      },
    })
    expect(buildOssConfig({ ...base, S3_PUBLIC_ENDPOINT: 'https://oss.example.com' }).s3.publicEndpoint).toBe('https://oss.example.com')
  })

  it('leaves the endpoint undefined for AWS S3', () => {
    expect(buildOssConfig({ STORAGE_DRIVER: 's3' }).s3.endpoint).toBeUndefined()
  })

  it('rejects unknown drivers at startup', () => {
    expect(() => buildOssConfig({ STORAGE_DRIVER: 'ftp' })).toThrow(/STORAGE_DRIVER/)
  })
})
