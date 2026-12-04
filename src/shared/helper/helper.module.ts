import type { Provider } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { Global, Module } from '@nestjs/common'

import { CronService, SYSTEM_CRON_QUEUE } from './cron.service'
import { QQService } from './qq.service'

const providers: Provider[] = [
  CronService,
  QQService,
]

@Global()
@Module({
  imports: [
    BullModule.registerQueue({ name: SYSTEM_CRON_QUEUE }),
  ],
  providers,
  exports: providers,
})
export class HelperModule {}
