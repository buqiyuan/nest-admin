import type { Provider } from '@nestjs/common'
import { Global, Module } from '@nestjs/common'

import { QQService } from './qq.service'

const providers: Provider[] = [
  QQService,
]

@Global()
@Module({
  providers,
  exports: providers,
})
export class HelperModule {}
