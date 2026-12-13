import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import Redis from 'ioredis'
import { Repository } from 'typeorm'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genOnlineUserKey } from '~/helper/genRedisKey'
import { AuthService } from '~/modules/auth/auth.service'
import { AccessTokenEntity } from '~/modules/auth/entities/access-token.entity'
import { TokenService } from '~/modules/auth/services/token.service'
import { SseService } from '~/modules/sse/sse.service'
import { getIpAddress } from '~/utils'
import { scanKeys } from '~/utils/redis.util'
import { parseUserAgent } from '~/utils/ua.util'

import { UserService } from '../../user/user.service'

import { OnlineUserInfo } from './online.model'

@Injectable()
export class OnlineService implements OnModuleDestroy {
  private readonly logger = new Logger(OnlineService.name)
  private countTimer: NodeJS.Timeout | null = null

  constructor(
    @InjectRedis() private redis: Redis,
    private readonly userService: UserService,
    private authService: AuthService,
    private tokenService: TokenService,
    private sseService: SseService,
    @InjectRepository(AccessTokenEntity)
    private accessTokenRepository: Repository<AccessTokenEntity>,
  ) {}

  onModuleDestroy() {
    if (this.countTimer)
      clearTimeout(this.countTimer)
  }

  /** 在线用户数量变动时通知前端，3 秒内多次变动只推送一次最新数量 */
  updateOnlineUserCount() {
    if (this.countTimer)
      return

    this.countTimer = setTimeout(() => {
      this.countTimer = null
      scanKeys(this.redis, genOnlineUserKey('*'))
        .then(keys => this.sseService.sendToAllUser({ type: 'updateOnlineUserCount', data: keys.length }))
        .catch(error => this.logger.error('推送在线用户数量失败', error))
    }, 3000)
    this.countTimer.unref()
  }

  async addOnlineUser(value: string, ip: string, ua: string) {
    const token = await this.accessTokenRepository.findOne({
      where: { value },
      relations: {
        user: { dept: true },
      },
    })
    if (!token)
      return

    const payload = await this.tokenService.verifyAccessToken(value)
    // 签发时总会带 exp；缺失时按已过期处理，不记录为在线
    const ttl = Math.floor((payload.exp ?? 0) - Date.now() / 1000)
    if (ttl <= 0)
      return

    const { os, browser } = parseUserAgent(ua)
    const result: OnlineUserInfo = {
      ip,
      address: await getIpAddress(ip),
      tokenId: token.id,
      uid: token.user.id,
      deptName: token.user.dept?.name ?? '',
      os,
      browser,
      username: token.user.username,
      time: token.created_at.toString(),
    }
    await this.redis.set(genOnlineUserKey(token.id), JSON.stringify(result), 'EX', ttl)
    this.updateOnlineUserCount()
  }

  async removeOnlineUser(value: string) {
    const token = await this.accessTokenRepository.findOne({
      where: { value },
      select: { id: true },
    })
    if (!token)
      return

    await this.redis.del(genOnlineUserKey(token.id))
    this.updateOnlineUserCount()
  }

  /** 移除所有在线用户 */
  async clearOnlineUser() {
    const keys = await scanKeys(this.redis, genOnlineUserKey('*'))
    if (keys.length)
      await this.redis.del(keys)
  }

  /**
   * 罗列在线用户列表
   */
  async listOnlineUser(value: string): Promise<OnlineUserInfo[]> {
    const token = await this.accessTokenRepository.findOne({
      where: { value },
      select: { id: true },
    })
    const keys = await scanKeys(this.redis, genOnlineUserKey('*'))
    if (!keys.length)
      return []

    const users = await this.redis.mget(keys)
    const rootUserId = await this.userService.findRootUserId()

    return users
      // 扫描与读取之间 key 可能已过期
      .filter((e): e is string => !!e)
      .map((e) => {
        const item = JSON.parse(e) as OnlineUserInfo
        item.isCurrent = token?.id === item.tokenId
        item.disable = item.isCurrent || item.uid === rootUserId
        return item
      })
      .sort((a, b) => a.time > b.time
        ? -1
        : 1)
  }

  /**
   * 下线指定用户
   */
  async kickUser(tokenId: string, user: IAuthUser): Promise<void> {
    const token = await this.accessTokenRepository.findOne({
      where: { id: tokenId },
      relations: { user: true },
    })
    if (!token)
      return

    const rootUserId = await this.userService.findRootUserId()
    const targetUid = token.user.id
    if (targetUid === rootUserId || targetUid === user.uid)
      throw new BusinessException(ErrorEnum.NOT_ALLOWED_TO_LOGOUT_USER)

    // 令牌可能已过期，此时只需清理残留的登录状态
    const targetUser = await this.tokenService.verifyAccessToken(token.value)
      .catch((): IAuthUser => ({ uid: targetUid, pv: 0 }))
    await this.authService.clearLoginStatus(targetUser, token.value)
  }
}
