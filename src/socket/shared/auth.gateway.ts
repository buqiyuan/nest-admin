import type { OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets'
import type { Namespace, Socket } from 'socket.io'
import { WebSocketServer } from '@nestjs/websockets'

import { TokenService } from '~/modules/auth/services/token.service'

import { BaseGateway } from '../base.gateway'
import { BusinessEvents } from '../business-event.constant'

/**
 * 需要登录才能连接的网关基类：握手时校验 access token 是否为服务端签发且仍有效
 */
export abstract class AuthGateway extends BaseGateway implements OnGatewayConnection, OnGatewayDisconnect {
  /** 命名空间网关注入的是 Namespace；挂载了 Redis adapter，emit 会同步到所有实例 */
  @WebSocketServer()
  protected namespace: Namespace

  constructor(protected readonly tokenService: TokenService) {
    super()
  }

  private authFailed(client: Socket) {
    client.send(this.gatewayMessageFormat(BusinessEvents.AUTH_FAILED, '认证失败'))
    client.disconnect()
  }

  private extractToken(client: Socket): string | undefined {
    const raw = client.handshake.auth?.token
      ?? client.handshake.query.token
      ?? client.handshake.headers.authorization
    const token = Array.isArray(raw)
      ? raw[0]
      : raw
    return typeof token === 'string'
      ? token.replace(/^Bearer\s+/i, '')
      : undefined
  }

  async handleConnection(client: Socket) {
    const token = this.extractToken(client)
    // 签名正确还不够，必须是登录时写入数据库、尚未注销的 access token
    if (!token || !(await this.tokenService.hasIssuedAccessToken(token)))
      return this.authFailed(client)

    super.handleConnect(client)
  }

  handleDisconnect(client: Socket) {
    super.handleDisconnect(client)
  }

  /** 向当前命名空间下所有实例的客户端广播 */
  broadcast(event: BusinessEvents, data: unknown) {
    this.namespace.emit('message', this.gatewayMessageFormat(event, data))
  }
}
