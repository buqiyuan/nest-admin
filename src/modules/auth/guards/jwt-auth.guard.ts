import type { NodeRequest } from '@nestjs/platform-node'

import type { IAppConfig } from '~/config'
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import Redis from 'ioredis'
import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { AppConfig, getRouterWhiteList } from '~/config'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genTokenBlacklistKey } from '~/helper/genRedisKey'
import { AuthService } from '~/modules/auth/auth.service'
import { UserService } from '~/modules/user/user.service'
import { checkIsDemoMode } from '~/utils'

import { PUBLIC_KEY } from '../auth.constant'
import { TokenService } from '../services/token.service'

function extractBearerToken(request: NodeRequest): string | undefined {
  const [scheme, token] = request.headers.authorization?.split(' ') ?? []
  if (scheme?.toLowerCase() === 'bearer' && token)
    return token

  // EventSource 无法设置请求头，SSE 通过 ?token= 传递
  if (request.headers.accept === 'text/event-stream' && typeof request.query.token === 'string')
    return request.query.token
}

/**
 * 全局鉴权守卫。@Public() 的接口不强制登录，但携带有效令牌时仍会解析出 request.user。
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly whiteList: Set<string>

  constructor(
    private reflector: Reflector,
    private authService: AuthService,
    private userService: UserService,
    private tokenService: TokenService,
    @InjectRedis() private readonly redis: Redis,
    @Inject(AppConfig.KEY) private appConfig: IAppConfig,
  ) {
    this.whiteList = new Set(getRouterWhiteList(appConfig.globalPrefix))
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<NodeRequest>()
    if (this.whiteList.has(request.path))
      return true

    // 白名单（登录、刷新、图片验证码）在上面已经返回。
    // 这里只认 IS_DEMO：演示站上除了那几个入口，其它写请求一律拒绝。
    // DEMO_MODE 不会进这个判断，它只锁内置管理员的账号和密码。
    if (request.method !== 'GET')
      checkIsDemoMode()

    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    const token = extractBearerToken(request)
    if (!token) {
      if (isPublic)
        return true
      throw new UnauthorizedException('未登录')
    }

    let user: IAuthUser
    try {
      user = await this.authenticate(token)
    }
    catch (error) {
      // 公开接口忽略无效令牌，按匿名访问处理
      if (isPublic)
        return true
      throw error
    }

    request.user = user
    request.accessToken = token

    if (request.headers.accept === 'text/event-stream' && request.params.uid != null && Number(request.params.uid) !== user.uid)
      throw new UnauthorizedException('路径参数 uid 与当前 token 登录的用户 uid 不一致')

    return true
  }

  private async authenticate(token: string): Promise<IAuthUser> {
    let payload: IAuthUser
    try {
      payload = await this.tokenService.verifyAccessToken(token)
    }
    catch {
      throw new BusinessException(ErrorEnum.INVALID_LOGIN)
    }
    if (!payload?.uid)
      throw new BusinessException(ErrorEnum.INVALID_LOGIN)

    const [blacklisted, issued, user, pv] = await Promise.all([
      this.redis.exists(genTokenBlacklistKey(token)),
      // 只认可登录接口签发并入库的令牌，即使签名密钥泄露也无法伪造
      this.tokenService.hasIssuedAccessToken(token),
      this.userService.findUserById(payload.uid),
      this.authService.getPasswordVersionByUid(payload.uid),
    ])
    // 禁用、删除、黑名单、库里没有这枚令牌，或者密码版本对不上（Redis 里还没有版本号也算），都算登录失效。
    // pv 来自 Redis，是字符串；令牌里是数字。写成 !== payload.pv 的话，"1" 和 1 永远不相等，所有人都会被踢下线。
    if (blacklisted || !issued || !user || pv !== `${payload.pv}`)
      throw new BusinessException(ErrorEnum.INVALID_LOGIN)

    if (!this.appConfig.multiDeviceLogin) {
      const latestToken = await this.authService.getTokenByUid(payload.uid)
      if (token !== latestToken)
        throw new BusinessException(ErrorEnum.ACCOUNT_LOGGED_IN_ELSEWHERE)
    }

    return {
      uid: payload.uid,
      pv: payload.pv,
      exp: payload.exp,
      iat: payload.iat,
      // 不信任令牌里的 roles，以数据库当前绑定为准
      roles: await this.authService.getRoleValuesByUid(payload.uid),
    }
  }
}
