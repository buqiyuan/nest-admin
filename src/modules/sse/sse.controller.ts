import type { NodeRequest } from '@nestjs/platform-node'

import { BeforeApplicationShutdown, Controller, Headers, Logger, Param, ParseIntPipe, Req, Sse } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import { interval, Observable } from 'rxjs'

import { Ip } from '~/common/decorators/http.decorator'
import { ApiSecurityAuth } from '~/common/decorators/swagger.decorator'
import { AccessToken } from '~/modules/auth/decorators/access-token.decorator'

import { OnlineService } from '../system/online/online.service'

import { MessageEvent, SseService } from './sse.service'

@ApiTags('System - sse模块')
@ApiSecurityAuth()
@SkipThrottle()
@Controller('sse')
export class SseController implements BeforeApplicationShutdown {
  private readonly logger = new Logger(SseController.name)

  constructor(private readonly sseService: SseService, private onlineService: OnlineService) { }

  // 先关闭 SSE 长连接，否则 HTTP 服务器会一直等待这些连接结束
  beforeApplicationShutdown() {
    this.sseService.closeLocalClients()
  }

  @ApiOperation({ summary: '服务端推送消息' })
  @Sse(':uid')
  sse(
    @Param('uid', ParseIntPipe) uid: number,
    @Req() req: NodeRequest,
    @AccessToken() accessToken: string,
    @Ip() ip: string,
    @Headers('user-agent') ua: string,
  ): Observable<MessageEvent> {
    this.onlineService.addOnlineUser(accessToken, ip, ua).catch((error) => {
      this.logger.error('记录在线用户失败', error)
    })

    return new Observable((subscriber) => {
      // 定时推送，保持连接（避免被代理按空闲超时断开）
      const heartbeat = interval(12000).subscribe(() => subscriber.next({ type: 'ping' }))
      this.sseService.addClient(uid, subscriber)

      req.once('close', () => {
        heartbeat.unsubscribe()
        this.sseService.removeClient(uid, subscriber)
        this.onlineService.removeOnlineUser(accessToken).catch((error) => {
          this.logger.error('移除在线用户失败', error)
        })
      })
    })
  }
}
