import type Redis from 'ioredis'
import { createCache } from 'cache-manager'
import Keyv from 'keyv'
import { describe, expect, it } from 'vitest'

import { RedisKeyvStore } from './redis-keyv.store'

/** 只实现 RedisKeyvStore 用到的命令，记录 SET 的参数以便断言过期时间 */
function createFakeRedis() {
  const data = new Map<string, string>()
  const setCalls: unknown[][] = []
  const redis = {
    get: async (key: string) => data.get(key) ?? null,
    mget: async (keys: string[]) => keys.map(key => data.get(key) ?? null),
    set: async (key: string, value: string, ...args: unknown[]) => {
      setCalls.push([key, value, ...args])
      data.set(key, value)
      return 'OK'
    },
    exists: async (key: string) => Number(data.has(key)),
    del: async (key: string) => Number(data.delete(key)),
    scan: async (_cursor: string, _match: string, pattern: string) => {
      const prefix = pattern.slice(0, -1)
      return [
        '0',
        [
          ...data.keys(),
        ].filter(key => key.startsWith(prefix)),
      ]
    },
    unlink: async (...keys: string[]) => keys.filter(key => data.delete(key)).length,
  }
  return { redis: redis as unknown as Redis, data, setCalls }
}

/**
 * 与 @nestjs/cache-manager 的装配方式一致：store 先被项目依赖的 Keyv（peer 依赖）包装，再交给 cache-manager。
 * cache-manager 7 的类型声明仍引用 keyv 5，两者的 Keyv 类型不兼容，运行时由 Nest 以同样方式传入。
 */
function createCacheWithStore() {
  const fake = createFakeRedis()
  const keyv = new Keyv({
    store: new RedisKeyvStore(fake.redis, 'cache:'),
  })
  const cache = createCache({
    stores: [keyv as never],
  })
  return { cache, ...fake }
}

describe('redisKeyvStore', () => {
  it('round-trips values under the configured prefix', async () => {
    const { cache, data } = createCacheWithStore()

    await cache.set('user', { id: 1 })

    expect(await cache.get('user')).toEqual({ id: 1 })
    expect([
      ...data.keys(),
    ]).toEqual(['cache:user'])
  })

  // Keyv 6 向存储传绝对过期时间；若误当成相对 ttl（或反之），缓存会立即失效或几乎永不过期
  it('expires keys at an absolute timestamp via PXAT', async () => {
    const { cache, setCalls } = createCacheWithStore()
    const before = Date.now()

    await cache.set('token', 'abc', 60_000)

    const [, , mode, expiresAt] = setCalls[0] as [string, string, string, number]
    expect(mode).toBe('PXAT')
    expect(expiresAt).toBeGreaterThanOrEqual(before + 60_000)
    expect(expiresAt).toBeLessThan(Date.now() + 60_000 + 1000)
  })

  it('does not write values that are already expired', async () => {
    const fake = createFakeRedis()
    const store = new RedisKeyvStore(fake.redis, 'cache:')
    fake.data.set('cache:stale', 'old')

    await store.set('stale', 'new', Date.now() - 1)

    expect(fake.data.has('cache:stale')).toBe(false)
  })

  it('clears only keys under its own prefix', async () => {
    const { cache, data } = createCacheWithStore()
    data.set('other:key', 'keep')
    await cache.set('a', 1)

    await cache.clear()

    expect([
      ...data.keys(),
    ]).toEqual(['other:key'])
  })
})
