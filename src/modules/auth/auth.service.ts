import type { IAppConfig, ISecurityConfig } from '~/config'
import { Inject, Injectable } from '@nestjs/common'

import Redis from 'ioredis'
import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { AppConfig, SecurityConfig } from '~/config'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genAuthPermKey, genAuthTokenKey, genTokenBlacklistKey } from '~/helper/genRedisKey'
import { UserService } from '~/modules/user/user.service'
import { hashPassword } from '~/utils'

import { LoginLogService } from '../system/log/services/login-log.service'
import { MenuService } from '../system/menu/menu.service'
import { RoleService } from '../system/role/role.service'

import { LoginToken } from './models/auth.model'
import { TokenService } from './services/token.service'

@Injectable()
export class AuthService {
  constructor(
    @InjectRedis() private readonly redis: Redis,
    private menuService: MenuService,
    private roleService: RoleService,
    private userService: UserService,
    private loginLogService: LoginLogService,
    private tokenService: TokenService,
    @Inject(SecurityConfig.KEY) private securityConfig: ISecurityConfig,
    @Inject(AppConfig.KEY) private appConfig: IAppConfig,
  ) {}

  /**
   * 账号密码登录，返回访问令牌和刷新令牌。
   * 刷新令牌交给客户端保存，访问令牌过期后用它换新的一对，不必重新输密码。
   */
  async login(
    username: string,
    password: string,
    ip: string,
    ua: string,
  ): Promise<LoginToken> {
    const user = await this.userService.findUserByUserName(username)
    if (!user) {
      // 用户不存在时同样计算一次哈希，避免通过响应耗时探测用户名是否存在
      await hashPassword(password)
      throw new BusinessException(ErrorEnum.INVALID_USERNAME_PASSWORD)
    }

    if (!(await this.userService.verifyPassword(user, password)))
      throw new BusinessException(ErrorEnum.INVALID_USERNAME_PASSWORD)

    const roles = await this.roleService.getRoleValuesByUser(user.id)
    const pv = await this.userService.getPasswordVersion(user.id)
    const token = await this.tokenService.generateAccessToken(user.id, roles, pv)

    // 禁止多端登录时，只有最近一次登录的令牌有效
    await this.redis.set(genAuthTokenKey(user.id), token.accessToken, 'EX', this.securityConfig.jwtExpire)
    await this.refreshPermissionsCache(user.id)
    await this.loginLogService.create(user.id, ip, ua)

    return {
      token: token.accessToken,
      refreshToken: token.refreshToken,
    }
  }

  /**
   * 用 refreshToken 轮换令牌。调用方不需要持有仍有效的 access token。
   * 新的访问令牌写回「最新会话」，否则单端登录会把刚换到的令牌当成异地登录。
   */
  async refresh(refreshToken: string): Promise<LoginToken> {
    const rotated = await this.tokenService.refreshByRefreshToken(refreshToken)
    await this.redis.set(
      genAuthTokenKey(rotated.uid),
      rotated.accessToken,
      'EX',
      this.securityConfig.jwtExpire,
    )
    return {
      token: rotated.accessToken,
      refreshToken: rotated.refreshToken,
    }
  }

  /**
   * 重置密码。演示环境下对内置管理员的限制在 UserService.forceUpdatePassword。
   */
  async resetPassword(username: string, password: string) {
    const user = await this.userService.findUserByUserName(username)
    if (!user)
      throw new BusinessException(ErrorEnum.USER_NOT_FOUND)

    await this.userService.forceUpdatePassword(user.id, password)
  }

  /**
   * 退出当前这枚访问令牌。
   *
   * 黑名单先写、库后删。并发请求就算还查得到令牌行，也会被黑名单拦住。
   * TTL 用 JWT 剩下的寿命；已经过期的令牌验签就会失败，不必再占一个 key。
   *
   * 允许多端时只删这一枚访问令牌，刷新令牌由外键跟着删，其它端不动。
   * 单端登录必须把这个用户的令牌全部清掉。只删当前这一枚的话，
   * 别的端留下的 refreshToken 还能换一枚新访问令牌，并写回「最新会话」。
   */
  async clearLoginStatus(user: IAuthUser, accessToken: string): Promise<void> {
    const ttl = user.exp
      ? Math.ceil(user.exp - Date.now() / 1000)
      : this.securityConfig.jwtExpire
    if (ttl > 0)
      await this.redis.set(genTokenBlacklistKey(accessToken), 1, 'EX', ttl)

    if (this.appConfig.multiDeviceLogin)
      await this.tokenService.removeAccessToken(accessToken)
    else
      await this.userService.forbidden(user.uid)
  }

  async getMenus(uid: number) {
    return this.menuService.getMenus(uid)
  }

  async getPermissions(uid: number): Promise<string[]> {
    return this.menuService.getPermissions(uid)
  }

  /** 缓存不存在时返回 null，由调用方回源 */
  async getPermissionsCache(uid: number): Promise<string[] | null> {
    const permissionString = await this.redis.get(genAuthPermKey(uid))
    return permissionString
      ? JSON.parse(permissionString)
      : null
  }

  async refreshPermissionsCache(uid: number): Promise<string[]> {
    const permissions = await this.getPermissions(uid)
    await this.redis.set(genAuthPermKey(uid), JSON.stringify(permissions))
    return permissions
  }

  async getPasswordVersionByUid(uid: number): Promise<string | null> {
    return this.userService.peekPasswordVersion(uid)
  }

  /**
   * 当前用户在数据库中的角色值。RBAC 以此为准，忽略令牌里携带的 roles。
   */
  async getRoleValuesByUid(uid: number): Promise<string[]> {
    return this.roleService.getRoleValuesByUser(uid)
  }

  async getTokenByUid(uid: number): Promise<string | null> {
    return this.redis.get(genAuthTokenKey(uid))
  }
}
