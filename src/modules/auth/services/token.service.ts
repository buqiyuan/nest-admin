import type { EntityManager } from 'typeorm'
import type { ISecurityConfig } from '~/config'
import { Inject, Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import dayjs from 'dayjs'
import Redis from 'ioredis'
import { DataSource, Repository } from 'typeorm'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { SecurityConfig } from '~/config'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genOnlineUserKey, genTokenBlacklistKey } from '~/helper/genRedisKey'
import { RoleService } from '~/modules/system/role/role.service'
import { UserEntity } from '~/modules/user/user.entity'
import { UserService } from '~/modules/user/user.service'
import { generateUUID } from '~/utils'

import { REFRESH_TOKEN_TYPE } from '../auth.constant'
import { AccessTokenEntity } from '../entities/access-token.entity'
import { RefreshTokenEntity } from '../entities/refresh-token.entity'

/** 轮换成功后交给登录态使用的令牌对。uid 用来更新单端登录记录。 */
export interface RotatedTokenPair {
  accessToken: string
  refreshToken: string
  uid: number
}

interface RefreshJwtPayload {
  uuid?: unknown
  tokenType?: unknown
}

function invalidLogin(): BusinessException {
  return new BusinessException(ErrorEnum.INVALID_LOGIN)
}

/**
 * 令牌服务
 */
@Injectable()
export class TokenService {
  constructor(
    private jwtService: JwtService,
    private roleService: RoleService,
    private userService: UserService,
    private dataSource: DataSource,
    @InjectRedis() private redis: Redis,
    @Inject(SecurityConfig.KEY) private securityConfig: ISecurityConfig,
    @InjectRepository(AccessTokenEntity)
    private accessTokenRepository: Repository<AccessTokenEntity>,
    @InjectRepository(RefreshTokenEntity)
    private refreshTokenRepository: Repository<RefreshTokenEntity>,
  ) {}

  /**
   * 用 refreshToken 轮换出新的访问令牌和刷新令牌。
   *
   * 不要求当前 access token 仍在有效期内：客户端拿过期的访问令牌来换是正常路径。
   * 校验签名（刷新密钥）、库中记录、过期时间、用户仍可用、密码版本和黑名单，缺一不可。
   * 旧刷新令牌在签发新令牌前就被删掉；并发或重放只会有一次成功，其余直接拒绝，不会再签发。
   */
  async refreshByRefreshToken(refreshToken: string): Promise<RotatedTokenPair> {
    await this.verifyRefreshToken(refreshToken)

    const record = await this.refreshTokenRepository.findOne({
      where: { value: refreshToken },
      relations: {
        accessToken: {
          user: true,
        },
      },
    })
    const accessToken = record?.accessToken
    const userId = Number(accessToken?.user?.id)
    if (!record || !accessToken || !Number.isInteger(userId) || userId <= 0)
      throw invalidLogin()

    // JWT exp 与库里的 expired_at 都要看。只改其中一边不能把令牌续活。
    if (record.expired_at.getTime() <= Date.now())
      throw invalidLogin()

    const accessPayload = await this.readAccessPayload(accessToken.value)
    if (Number(accessPayload.uid) !== userId)
      throw invalidLogin()

    // 与守卫相同：禁用、删除的用户不能续期。这里用 peek，避免 Redis 丢版本号时被重新初始化成 1。
    const user = await this.userService.findUserById(userId)
    const pv = await this.userService.peekPasswordVersion(userId)
    if (!user || pv == null || pv !== `${accessPayload.pv}`)
      throw invalidLogin()

    if (await this.redis.exists(genTokenBlacklistKey(accessToken.value)))
      throw invalidLogin()

    const roles = await this.roleService.getRoleValuesByUser(userId)
    const rotated = await this.dataSource.transaction(async (manager) => {
      // 先删刷新令牌并看影响行数，作为一次性消费锁。删不到说明已被轮换或吊销。
      const consumed = await manager.delete(RefreshTokenEntity, { id: record.id })
      if (Number(consumed.affected) !== 1)
        throw invalidLogin()

      await manager.delete(AccessTokenEntity, { id: accessToken.id })
      return this.insertTokenPair(userId, roles, Number(pv), manager)
    })

    await this.redis.del(genOnlineUserKey(accessToken.id))
    return {
      ...rotated,
      uid: userId,
    }
  }

  /**
   * 签发 AccessToken 与 RefreshToken 并写入数据库。
   * 两行在同一事务里提交，避免只留下无法刷新的访问令牌。
   * @param uid 用户 ID
   * @param roles 角色标识，仅用于前端展示，权限校验以数据库中的当前角色为准
   * @param pv 当前密码版本号，修改密码后旧令牌因版本不一致而失效
   */
  async generateAccessToken(uid: number, roles: string[], pv: number) {
    return this.dataSource.transaction(manager => this.insertTokenPair(uid, roles, pv, manager))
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
      return await this.accessTokenRepository.existsBy({ value })
    }
    catch {
      return false
    }
  }

  /**
   * 移除 AccessToken，关联的 RefreshToken 由外键级联删除。
   */
  async removeAccessToken(value: string) {
    const accessToken = await this.accessTokenRepository.findOne({
      where: { value },
    })
    if (accessToken) {
      await this.redis.del(genOnlineUserKey(accessToken.id))
      await this.accessTokenRepository.remove(accessToken)
    }
  }

  /**
   * 移除 RefreshToken，并一并删除它绑定的访问令牌。
   */
  async removeRefreshToken(value: string) {
    const refreshToken = await this.refreshTokenRepository.findOne({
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
      await this.accessTokenRepository.remove(refreshToken.accessToken)
    }
    else {
      await this.refreshTokenRepository.remove(refreshToken)
    }
  }

  /**
   * 验证访问令牌签名。过期令牌会抛错；刷新流程要读密码版本时改走 readAccessPayload。
   */
  async verifyAccessToken(token: string): Promise<IAuthUser> {
    return this.jwtService.verifyAsync(token)
  }

  /**
   * 校验刷新令牌签名和声明。过期、算法不对、不是刷新令牌，都视为登录失效。
   */
  private async verifyRefreshToken(token: string): Promise<void> {
    if (!token)
      throw invalidLogin()

    let payload: RefreshJwtPayload
    try {
      payload = await this.jwtService.verifyAsync<RefreshJwtPayload>(token, {
        secret: this.securityConfig.refreshSecret,
        algorithms: ['HS256'],
      })
    }
    catch {
      throw invalidLogin()
    }

    if (payload?.tokenType !== REFRESH_TOKEN_TYPE || typeof payload.uuid !== 'string' || !payload.uuid)
      throw invalidLogin()
  }

  /**
   * 读取访问令牌里的 uid / pv。刷新时访问令牌往往已经过期，只校验签名，不看 exp。
   */
  private async readAccessPayload(token: string): Promise<IAuthUser> {
    try {
      const payload = await this.jwtService.verifyAsync<IAuthUser>(token, {
        ignoreExpiration: true,
        algorithms: ['HS256'],
      })
      if (!payload?.uid || payload.pv == null)
        throw invalidLogin()
      return payload
    }
    catch (error) {
      if (error instanceof BusinessException)
        throw error
      throw invalidLogin()
    }
  }

  /** 在调用方给定的事务里写入一对新令牌。刷新令牌的 JWT 寿命用 refreshExpire，而不是访问令牌的 jwtExpire。 */
  private async insertTokenPair(uid: number, roles: string[], pv: number, manager: EntityManager) {
    // jti 保证同一秒、同一用户签出的访问令牌也不相同。否则新旧两行的 value 一样，删掉旧行后客户端手里的字符串仍然有效。
    const accessJwt = await this.jwtService.signAsync({
      uid,
      pv,
      roles,
      jti: generateUUID(),
    })

    const accessToken = manager.create(AccessTokenEntity, {
      value: accessJwt,
      expired_at: dayjs().add(this.securityConfig.jwtExpire, 'second').toDate(),
    })
    accessToken.user = { id: uid } as UserEntity
    await manager.save(accessToken)

    const refreshJwt = await this.generateRefreshToken(accessToken, dayjs(), manager)
    return {
      accessToken: accessJwt,
      refreshToken: refreshJwt,
    }
  }

  /**
   * 生成新的 RefreshToken 并存入数据库。
   * 必须显式指定 refreshSecret 和 refreshExpire：JwtModule 的默认寿命是访问令牌的，短于刷新令牌。
   */
  private async generateRefreshToken(
    accessToken: AccessTokenEntity,
    now: dayjs.Dayjs,
    manager: EntityManager,
  ): Promise<string> {
    const refreshTokenSign = await this.jwtService.signAsync({
      uuid: generateUUID(),
      tokenType: REFRESH_TOKEN_TYPE,
    }, {
      secret: this.securityConfig.refreshSecret,
      expiresIn: this.securityConfig.refreshExpire,
      algorithm: 'HS256',
    })

    const refreshToken = manager.create(RefreshTokenEntity, {
      value: refreshTokenSign,
      expired_at: now.add(this.securityConfig.refreshExpire, 'second').toDate(),
      accessToken,
    })
    await manager.save(refreshToken)
    return refreshTokenSign
  }
}
