import type { ISecurityConfig } from '~/config'
import { Inject, Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import dayjs from 'dayjs'

import Redis from 'ioredis'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { SecurityConfig } from '~/config'
import { genAuthPVKey, genOnlineUserKey } from '~/helper/genRedisKey'
import { RoleService } from '~/modules/system/role/role.service'
import { UserEntity } from '~/modules/user/user.entity'
import { generateUUID } from '~/utils'

import { AccessTokenEntity } from '../entities/access-token.entity'
import { RefreshTokenEntity } from '../entities/refresh-token.entity'

/**
 * 令牌服务
 */
@Injectable()
export class TokenService {
  constructor(
    private jwtService: JwtService,
    private roleService: RoleService,
    @InjectRedis() private redis: Redis,
    @Inject(SecurityConfig.KEY) private securityConfig: ISecurityConfig,
  ) {}

  /**
   * 根据accessToken刷新AccessToken与RefreshToken
   * @param accessToken
   */
  async refreshToken(accessToken: AccessTokenEntity) {
    const { user, refreshToken } = accessToken

    if (refreshToken) {
      const now = dayjs()
      // 判断refreshToken是否过期
      if (now.isAfter(refreshToken.expired_at))
        return null

      const roleValues = await this.roleService.getRoleValuesByUser(user.id)
      const pv = Number(await this.redis.get(genAuthPVKey(user.id)))
      if (!pv)
        return null

      // 如果没过期则生成新的access_token和refresh_token
      const token = await this.generateAccessToken(user.id, roleValues, pv)

      await accessToken.remove()
      return token
    }
    return null
  }

  /**
   * 签发 AccessToken 与 RefreshToken 并写入数据库
   * @param uid 用户 ID
   * @param roles 角色标识，仅用于前端展示，权限校验以数据库中的当前角色为准
   * @param pv 当前密码版本号，修改密码后旧令牌因版本不一致而失效
   */
  async generateAccessToken(uid: number, roles: string[], pv: number) {
    const payload: IAuthUser = {
      uid,
      pv,
      roles,
    }

    const jwtSign = await this.jwtService.signAsync(payload)

    // 生成accessToken
    const accessToken = new AccessTokenEntity()
    accessToken.value = jwtSign
    accessToken.user = { id: uid } as UserEntity
    accessToken.expired_at = dayjs()
      .add(this.securityConfig.jwtExpire, 'second')
      .toDate()

    await accessToken.save()

    // 生成refreshToken
    const refreshToken = await this.generateRefreshToken(accessToken, dayjs())

    return {
      accessToken: jwtSign,
      refreshToken,
    }
  }

  /**
   * 生成新的RefreshToken并存入数据库
   * @param accessToken
   * @param now
   */
  async generateRefreshToken(
    accessToken: AccessTokenEntity,
    now: dayjs.Dayjs,
  ): Promise<string> {
    const refreshTokenPayload = {
      uuid: generateUUID(),
    }

    const refreshTokenSign = await this.jwtService.signAsync(refreshTokenPayload, {
      secret: this.securityConfig.refreshSecret,
    })

    const refreshToken = new RefreshTokenEntity()
    refreshToken.value = refreshTokenSign
    refreshToken.expired_at = now
      .add(this.securityConfig.refreshExpire, 'second')
      .toDate()
    refreshToken.accessToken = accessToken

    await refreshToken.save()

    return refreshTokenSign
  }

  /**
   * access token 必须是本服务签发并写入 user_access_tokens 的值。
   * 只凭签名（哪怕密钥曾经泄露）不能通过。
   */
  async hasIssuedAccessToken(value: string): Promise<boolean> {
    if (!value)
      return false

    try {
      await this.verifyAccessToken(value)
      return await AccessTokenEntity.existsBy({ value })
    }
    catch {
      return false
    }
  }

  /**
   * 移除AccessToken且自动移除关联的RefreshToken
   * @param value
   */
  async removeAccessToken(value: string) {
    const accessToken = await AccessTokenEntity.findOne({
      where: { value },
    })
    if (accessToken) {
      await this.redis.del(genOnlineUserKey(accessToken.id))
      await accessToken.remove()
    }
  }

  /**
   * 移除RefreshToken
   * @param value
   */
  async removeRefreshToken(value: string) {
    const refreshToken = await RefreshTokenEntity.findOne({
      where: { value },
      relations: {
        accessToken: true,
      },
    })
    if (!refreshToken)
      return

    if (refreshToken.accessToken) {
      await this.redis.del(genOnlineUserKey(refreshToken.accessToken.id))
      // 刷新令牌随访问令牌级联删除
      await refreshToken.accessToken.remove()
    }
    else {
      await refreshToken.remove()
    }
  }

  /**
   * 验证Token是否正确,如果正确则返回所属用户对象
   * @param token
   */
  async verifyAccessToken(token: string): Promise<IAuthUser> {
    return this.jwtService.verifyAsync(token)
  }
}
