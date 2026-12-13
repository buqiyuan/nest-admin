import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger, OnApplicationBootstrap } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Job, Queue } from 'bullmq'
import { LessThan, Repository } from 'typeorm'

import { AccessTokenEntity } from '../entities/access-token.entity'

/** 沿用原来的队列名：调度器存在 Redis 里，改名会留下一个没有 worker 消费的旧调度 */
export const TOKEN_CLEANUP_QUEUE = 'system-cron'

const PURGE_EXPIRED_TOKENS = 'purge-expired-tokens'

/**
 * 每天清理过期令牌。调度器存放在 Redis 中，多实例部署时同一时刻只会有一个 worker 执行。
 */
@Processor(TOKEN_CLEANUP_QUEUE)
export class TokenCleanupProcessor extends WorkerHost implements OnApplicationBootstrap {
  private logger = new Logger(TokenCleanupProcessor.name)

  constructor(
    @InjectQueue(TOKEN_CLEANUP_QUEUE) private readonly queue: Queue,
    @InjectRepository(AccessTokenEntity)
    private readonly accessTokenRepository: Repository<AccessTokenEntity>,
  ) {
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
    const { affected } = await this.accessTokenRepository.delete({
      expired_at: LessThan(new Date()),
    })
    this.logger.log(`删除了 ${affected ?? 0} 个过期的 token`)
  }
}
