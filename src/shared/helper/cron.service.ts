import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger, OnApplicationBootstrap } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { LessThan } from 'typeorm'

import { AccessTokenEntity } from '~/modules/auth/entities/access-token.entity'

export const SYSTEM_CRON_QUEUE = 'system-cron'

const PURGE_EXPIRED_TOKENS = 'purge-expired-tokens'

/**
 * 系统内置的定时维护任务。调度器存放在 Redis 中，多实例部署时同一时刻只会有一个 worker 执行。
 */
@Processor(SYSTEM_CRON_QUEUE)
export class CronService extends WorkerHost implements OnApplicationBootstrap {
  private logger = new Logger(CronService.name)

  constructor(@InjectQueue(SYSTEM_CRON_QUEUE) private readonly queue: Queue) {
    super()
  }

  async onApplicationBootstrap() {
    // 每天 0 点（服务器时区）清理过期令牌
    await this.queue.upsertJobScheduler(PURGE_EXPIRED_TOKENS, { pattern: '0 0 * * *' }, {
      name: PURGE_EXPIRED_TOKENS,
      opts: { removeOnComplete: 10, removeOnFail: 50 },
    })
  }

  async process(job: Job): Promise<void> {
    if (job.name === PURGE_EXPIRED_TOKENS)
      await this.deleteExpiredJWT()
  }

  async deleteExpiredJWT() {
    // 刷新令牌通过外键 ON DELETE CASCADE 一并删除
    const { affected } = await AccessTokenEntity.delete({
      expired_at: LessThan(new Date()),
    })
    this.logger.log(`删除了 ${affected ?? 0} 个过期的 token`)
  }
}
