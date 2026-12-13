import type { IOssConfig } from '~/config'

import { Provider } from '@nestjs/common'

import { OssConfig } from '~/config'

import { ObjectStorage } from './object-storage'
import { QiniuObjectStorage } from './qiniu.storage'
import { S3ObjectStorage } from './s3.storage'

/** 按 STORAGE_DRIVER 选择对象存储实现，业务代码只依赖 ObjectStorage */
export const objectStorageProvider: Provider = {
  provide: ObjectStorage,
  inject: [OssConfig.KEY],
  useFactory: (config: IOssConfig): ObjectStorage => {
    switch (config.driver) {
      case 's3':
        return new S3ObjectStorage(config.s3)
      case 'qiniu':
        return new QiniuObjectStorage(config.qiniu)
    }
  },
}
