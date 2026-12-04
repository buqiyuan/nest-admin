import type { RedisOptions } from 'ioredis'
import { Logger } from '@nestjs/common'
import Redis from 'ioredis'

type Listener = (data: any) => void

/**
 * 基于 Redis Pub/Sub 的跨实例事件总线。订阅连接进入订阅模式后不能执行普通命令，因此与发布连接分开。
 */
export class RedisSubPub {
  private readonly logger = new Logger(RedisSubPub.name)
  public readonly pubClient: Redis
  public readonly subClient: Redis
  private readonly listeners = new Map<string, Set<Listener>>()

  constructor(redisOptions: RedisOptions, private readonly channelPrefix = 'm-shop-channel#') {
    this.pubClient = new Redis(redisOptions)
    this.subClient = this.pubClient.duplicate()
    // 未监听 error 时 ioredis 会把每次重连失败打印为 Unhandled error event
    this.pubClient.on('error', error => this.logger.error(`pub 连接异常：${error.message}`))
    this.subClient.on('error', error => this.logger.error(`sub 连接异常：${error.message}`))
    this.subClient.on('message', (channel: string, message: string) => this.dispatch(channel, message))
  }

  async publish(event: string, data: unknown) {
    const channel = this.channelPrefix + event
    await this.pubClient.publish(channel, JSON.stringify(data))
  }

  async subscribe(event: string, callback: Listener) {
    const channel = this.channelPrefix + event
    let set = this.listeners.get(channel)
    if (!set) {
      set = new Set()
      this.listeners.set(channel, set)
      await this.subClient.subscribe(channel)
    }
    set.add(callback)
  }

  async unsubscribe(event: string, callback: Listener) {
    const channel = this.channelPrefix + event
    const set = this.listeners.get(channel)
    if (!set)
      return
    set.delete(callback)
    if (set.size === 0) {
      this.listeners.delete(channel)
      await this.subClient.unsubscribe(channel)
    }
  }

  async quit() {
    await Promise.allSettled([
      this.pubClient.quit(),
      this.subClient.quit(),
    ])
  }

  private dispatch(channel: string, message: string) {
    const set = this.listeners.get(channel)
    if (!set)
      return
    try {
      const data = JSON.parse(message)
      set.forEach(listener => listener(data))
    }
    catch (error) {
      this.logger.error(`处理订阅消息失败：${channel}`, error)
    }
  }
}
