import type Redis from 'ioredis'
import type { KeyvStoreAdapter, StoredData } from 'keyv'
import { EventEmitter } from 'node:events'

/**
 * 复用已有 ioredis 连接的 Keyv 存储，供 cache-manager 使用，避免再引入一套 Redis 客户端。
 * Keyv 负责序列化，这里只做字符串读写与过期（ttl 单位毫秒）。
 */
export class RedisKeyvStore extends EventEmitter implements KeyvStoreAdapter {
  opts: { prefix: string }
  namespace?: string

  constructor(private readonly redis: Redis, prefix: string) {
    super()
    this.opts = { prefix }
  }

  private key(key: string) {
    return `${this.opts.prefix}${key}`
  }

  async get<Value>(key: string): Promise<StoredData<Value> | undefined> {
    return ((await this.redis.get(this.key(key))) ?? undefined) as StoredData<Value> | undefined
  }

  async set(key: string, value: string, ttl?: number) {
    if (ttl)
      await this.redis.set(this.key(key), value, 'PX', ttl)
    else
      await this.redis.set(this.key(key), value)
  }

  async delete(key: string) {
    return (await this.redis.del(this.key(key))) > 0
  }

  async clear() {
    // 用 SCAN 分批删除，避免 KEYS 阻塞 Redis
    let cursor = '0'
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `${this.opts.prefix}*`, 'COUNT', 200)
      cursor = next
      if (keys.length)
        await this.redis.unlink(...keys)
    } while (cursor !== '0')
  }
}
