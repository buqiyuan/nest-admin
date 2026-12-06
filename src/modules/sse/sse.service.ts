import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Subscriber } from 'rxjs'
import { In } from 'typeorm'

import { ROOT_ROLE_ID } from '~/constants/system.constant'
import { RoleEntity } from '~/modules/system/role/role.entity'
import { UserEntity } from '~/modules/user/user.entity'
import { RedisSubPub } from '~/shared/redis/redis-subpub'
import { REDIS_PUBSUB } from '~/shared/redis/redis.constant'

export interface MessageEvent {
  data?: string | number | object
  id?: string
  type?: 'ping' | 'close' | 'updatePermsAndMenus' | 'updateOnlineUserCount'
  retry?: number
}

interface SseBroadcast {
  /** 不传表示推送给所有在线用户 */
  uids?: number[]
  event: MessageEvent
}

const SSE_CHANNEL = 'sse'

/**
 * SSE 连接只存在于建立连接的实例上。推送消息经 Redis 广播，各实例只投递给自己持有的连接，
 * 多实例部署时任意实例都能通知到全部在线用户。
 */
@Injectable()
export class SseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SseService.name)
  private readonly clients = new Map<number, Set<Subscriber<MessageEvent>>>()
  private readonly onBroadcast = (message: SseBroadcast) => this.deliver(message)

  constructor(@Inject(REDIS_PUBSUB) private readonly pubsub: RedisSubPub) {}

  async onModuleInit() {
    await this.pubsub.subscribe(SSE_CHANNEL, this.onBroadcast)
  }

  async onModuleDestroy() {
    await this.pubsub.unsubscribe(SSE_CHANNEL, this.onBroadcast)
  }

  addClient(uid: number, subscriber: Subscriber<MessageEvent>) {
    let set = this.clients.get(uid)
    if (!set) {
      set = new Set()
      this.clients.set(uid, set)
    }
    set.add(subscriber)
  }

  /** 移除与关闭指定端的连接(允许多端登录时的情况) */
  removeClient(uid: number, subscriber: Subscriber<MessageEvent>): void {
    const set = this.clients.get(uid)
    if (!set?.delete(subscriber))
      return
    subscriber.complete()
    if (set.size === 0)
      this.clients.delete(uid)
  }

  /** 关闭本实例上的所有连接，用于应用关闭 */
  closeLocalClients(): void {
    this.clients.forEach(set => set.forEach((subscriber) => {
      subscriber.next({ type: 'close', data: 'bye~' })
      subscriber.complete()
    }))
    this.clients.clear()
  }

  /** 推送给指定用户 */
  sendToClients(uid: number | number[], event: MessageEvent): void {
    this.broadcast({
      uids: [uid].flat(),
      event,
    })
  }

  /** 推送给所有用户 */
  sendToAllUser(event: MessageEvent): void {
    this.broadcast({ event })
  }

  private broadcast(message: SseBroadcast) {
    this.pubsub.publish(SSE_CHANNEL, message).catch((error) => {
      this.logger.error('SSE 消息广播失败', error)
    })
  }

  private deliver({ uids, event }: SseBroadcast) {
    const targets = uids ?? [
      ...this.clients.keys(),
    ]
    for (const uid of targets)
      this.clients.get(uid)?.forEach(subscriber => subscriber.next(event))
  }

  /**
   * 通知前端重新获取权限菜单
   */
  async noticeClientToUpdateMenusByUserIds(uid: number | number[]) {
    this.sendToClients(uid, { type: 'updatePermsAndMenus' })
  }

  /**
   * 通过menuIds通知用户更新权限菜单
   */
  async noticeClientToUpdateMenusByMenuIds(menuIds: number[]): Promise<void> {
    const roleMenus = await RoleEntity.find({
      where: {
        menus: {
          id: In(menuIds),
        },
      },
      select: { id: true },
    })
    // 超管的菜单不按关联表过滤，这个菜单没挂到超管角色上时也要通知到。
    const roleIds = roleMenus.map(n => n.id).concat(ROOT_ROLE_ID)
    await this.noticeClientToUpdateMenusByRoleIds(roleIds)
  }

  /**
   * 通过roleIds通知用户更新权限菜单
   */
  async noticeClientToUpdateMenusByRoleIds(roleIds: number[]): Promise<void> {
    const users = await UserEntity.find({
      where: {
        roles: {
          id: In(roleIds),
        },
      },
      select: { id: true },
    })
    if (users.length)
      await this.noticeClientToUpdateMenusByUserIds(users.map(n => n.id))
  }
}
