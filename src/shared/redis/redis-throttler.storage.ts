import type { ThrottlerStorage } from '@nestjs/throttler'
import type Redis from 'ioredis'

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>

/**
 * 固定窗口计数，超过 limit 后封禁 blockDuration，解封后重新计数（与官方内存存储语义一致）。
 * 计数、过期与封禁在一个 Lua 脚本里完成，多实例并发下也不会多放行。
 * 返回 [当前计数, 窗口剩余毫秒, 是否封禁, 封禁剩余毫秒]
 */
const THROTTLE_SCRIPT = `
local hitsKey, blockKey = KEYS[1], KEYS[2]
local ttl, limit, block = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])

local blockTtl = redis.call('PTTL', blockKey)
if blockTtl > 0 then
  return { limit + 1, blockTtl, 1, blockTtl }
end

local hits = redis.call('INCR', hitsKey)
if hits == 1 then
  redis.call('PEXPIRE', hitsKey, ttl)
end
local hitsTtl = redis.call('PTTL', hitsKey)

if hits > limit then
  if block > 0 then
    redis.call('SET', blockKey, '1', 'PX', block)
    redis.call('DEL', hitsKey)
    return { hits, hitsTtl, 1, block }
  end
  return { hits, hitsTtl, 1, hitsTtl }
end
return { hits, hitsTtl, 0, 0 }
`

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: Redis, private readonly prefix: string) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string): Promise<ThrottlerStorageRecord> {
    const base = `${this.prefix}${throttlerName}:${key}`
    const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] = await this.redis.eval(
      THROTTLE_SCRIPT,
      2,
      `${base}:hits`,
      `${base}:block`,
      ttl,
      limit,
      blockDuration,
    ) as [number, number, number, number]

    // ThrottlerGuard 以秒为单位写入 Retry-After 等响应头
    return {
      totalHits,
      timeToExpire: Math.ceil(timeToExpire / 1000),
      isBlocked: isBlocked === 1,
      timeToBlockExpire: Math.ceil(timeToBlockExpire / 1000),
    }
  }
}
