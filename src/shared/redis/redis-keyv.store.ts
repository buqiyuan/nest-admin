import type Redis from 'ioredis'
import type {
  KeyvStorageAdapter,
  KeyvStorageCapability,
  KeyvStorageEntry,
  KeyvStorageGetResult,
} from 'keyv'
import { Hookified } from 'hookified'
import { keyvStorageCapability } from 'keyv'

/**
 * 复用已有 ioredis 连接的 Keyv 6 存储，供 cache-manager 使用，避免再引入一套 Redis 客户端。
 * Keyv 负责序列化；这里只做字符串读写，过期时间是 Keyv 6 约定的绝对时间戳（毫秒），直接交给 Redis 的 PXAT。
 */
export class RedisKeyvStore extends Hookified implements KeyvStorageAdapter {
  namespace?: string

  constructor(private readonly redis: Redis, private readonly prefix: string) {
    super()
  }

  /** 声明支持绝对过期时间，Keyv 不再套一层把 expires 转回 ttl 的兼容适配器 */
  get capabilities(): KeyvStorageCapability {
    return keyvStorageCapability(this)
  }

  private key(key: string) {
    return `${this.prefix}${key}`
  }

  async get<Value>(key: string): Promise<KeyvStorageGetResult<Value>> {
    return (await this.redis.get(this.key(key))) ?? undefined
  }

  async getMany<Value>(keys: string[]): Promise<Array<KeyvStorageGetResult<Value | undefined>>> {
    if (!keys.length)
      return []
    const values = await this.redis.mget(keys.map(key => this.key(key)))
    return values.map(value => value ?? undefined)
  }

  async set(key: string, value: unknown, expires?: number): Promise<boolean> {
    // Keyv 已序列化成字符串；兜底处理直接传入非字符串的调用方
    const raw = typeof value === 'string'
      ? value
      : JSON.stringify(value)
    if (expires === undefined) {
      await this.redis.set(this.key(key), raw)
    }
    else if (expires <= Date.now()) {
      // 已过期的值不再写入，同时清掉旧值，避免读到过期数据
      await this.redis.unlink(this.key(key))
    }
    else {
      await this.redis.set(this.key(key), raw, 'PXAT', expires)
    }
    return true
  }

  async setMany<Value>(entries: KeyvStorageEntry<Value>[]): Promise<boolean[]> {
    return Promise.all(entries.map(({ key, value, expires }) => this.set(key, value, expires)))
  }

  async delete(key: string): Promise<boolean> {
    return (await this.redis.del(this.key(key))) > 0
  }

  async deleteMany(keys: string[]): Promise<boolean[]> {
    return Promise.all(keys.map(key => this.delete(key)))
  }

  async has(key: string): Promise<boolean> {
    return (await this.redis.exists(this.key(key))) > 0
  }

  async hasMany(keys: string[]): Promise<boolean[]> {
    return Promise.all(keys.map(key => this.has(key)))
  }

  async clear(): Promise<void> {
    // 用 SCAN 分批删除，避免 KEYS 阻塞 Redis；只清理本前缀下的键
    let cursor = '0'
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `${this.prefix}*`, 'COUNT', 200)
      cursor = next
      if (keys.length)
        await this.redis.unlink(...keys)
    } while (cursor !== '0')
  }
}
