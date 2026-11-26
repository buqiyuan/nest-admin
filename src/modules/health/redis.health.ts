import { Injectable } from '@nestjs/common'
import { HealthIndicatorService } from '@nestjs/terminus'
import Redis from 'ioredis'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async pingCheck<const TKey extends string>(key: TKey) {
    const indicator = this.healthIndicatorService.check(key)
    try {
      await this.redis.ping()
      return indicator.up()
    }
    catch (error) {
      return indicator.down({
        message: error instanceof Error
          ? error.message
          : String(error),
      })
    }
  }
}
