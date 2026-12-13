import { Global, Inject, Logger, Module, OnApplicationShutdown, Provider } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'

import { REDIS_CLIENT } from '~/common/decorators/inject-redis.decorator'
import { ConfigKeyPaths, IRedisConfig } from '~/config'

import { RedisSubPub } from './redis-subpub'
import { REDIS_PUBSUB } from './redis.constant'

const providers: Provider[] = [
  {
    provide: REDIS_CLIENT,
    inject: [ConfigService],
    useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => {
      const logger = new Logger('Redis')
      const client = new Redis(configService.get<IRedisConfig>('redis'))
      client.once('ready', () => logger.log('Redis connected'))
      client.on('error', error => logger.error(error.message))
      return client
    },
  },
  {
    provide: REDIS_PUBSUB,
    inject: [ConfigService],
    useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => new RedisSubPub(configService.get<IRedisConfig>('redis')),
  },
]

@Global()
@Module({
  providers,
  exports: providers,
})
export class RedisModule implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(REDIS_PUBSUB) private readonly pubsub: RedisSubPub,
  ) {}

  async onApplicationShutdown() {
    await Promise.allSettled([
      this.redis.quit(),
      this.pubsub.quit(),
    ])
  }
}
