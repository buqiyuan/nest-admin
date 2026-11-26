import type Redis from 'ioredis'
import type { RedisKeys } from '~/constants/cache.constant'

type Prefix = 'm-shop'
const prefix = 'm-shop'

export function getRedisKey<T extends string = RedisKeys | '*'>(key: T, ...concatKeys: string[]): `${Prefix}:${T}${string | ''}` {
  return `${prefix}:${key}${
    concatKeys && concatKeys.length
      ? `:${concatKeys.join('_')}`
      : ''
  }`
}

/** 用 SCAN 列出匹配的 key，避免 KEYS 在数据量大时阻塞 Redis */
export async function scanKeys(redis: Redis, pattern: string, count = 500): Promise<string[]> {
  const keys = new Set<string>()
  let cursor = '0'
  do {
    const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', count)
    cursor = next
    // SCAN 可能重复返回同一个 key
    batch.forEach(key => keys.add(key))
  } while (cursor !== '0')
  return [...keys]
}
