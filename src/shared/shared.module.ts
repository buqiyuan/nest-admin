import { BullModule } from '@nestjs/bullmq'
import { CacheModule } from '@nestjs/cache-manager'
import { Global, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventEmitterModule } from '@nestjs/event-emitter'
import { ThrottlerModule } from '@nestjs/throttler'
import Redis from 'ioredis'

import { REDIS_CLIENT } from '~/common/decorators/inject-redis.decorator'
import { ConfigKeyPaths, IRedisConfig } from '~/config'
import { API_CACHE_PREFIX } from '~/constants/cache.constant'
import { getRedisKey } from '~/utils/redis.util'

import { HelperModule } from './helper/helper.module'
import { LoggerModule } from './logger/logger.module'
import { MailerModule } from './mailer/mailer.module'
import { RedisKeyvStore } from './redis/redis-keyv.store'
import { RedisThrottlerStorage } from './redis/redis-throttler.storage'
import { RedisModule } from './redis/redis.module'

@Global()
@Module({
  imports: [
    LoggerModule,
    RedisModule,
    // 进程内领域事件：模块之间通过事件解耦副作用（如菜单、角色变更后刷新权限缓存），不再互相注入
    EventEmitterModule.forRoot(),
    // 接口缓存（CacheInterceptor）写入 Redis，多实例共享；适配器由 @nestjs/cache-manager 包装成 Keyv
    CacheModule.registerAsync({
      isGlobal: true,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => ({
        stores: [
          new RedisKeyvStore(redis, getRedisKey(API_CACHE_PREFIX)),
        ],
      }),
    }),
    // 限流计数存放在 Redis，多实例部署时按全局请求数限流
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => ({
        throttlers: [
          { limit: 20, ttl: 60_000 },
        ],
        storage: new RedisThrottlerStorage(redis, getRedisKey('throttler:')),
      }),
    }),
    // BullMQ 的 worker 需要阻塞命令，必须使用独立连接，因此传配置而不是复用 REDIS_CLIENT
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => ({
        connection: {
          ...configService.get<IRedisConfig>('redis'),
          maxRetriesPerRequest: null,
        },
        prefix: getRedisKey('bullmq'),
      }),
    }),
    MailerModule,
    HelperModule,
  ],
  exports: [MailerModule, HelperModule],
})
export class SharedModule {}
