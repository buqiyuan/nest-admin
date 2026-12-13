import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genOnlineUserKey, genTokenBlacklistKey } from '~/helper/genRedisKey'

import { REFRESH_TOKEN_TYPE } from '../auth.constant'
import { AccessTokenEntity } from '../entities/access-token.entity'
import { RefreshTokenEntity } from '../entities/refresh-token.entity'
import { TokenService } from './token.service'

const REFRESH = 'good-refresh'
const ACCESS = 'good-access'
const REFRESH_SECRET = 'r'.repeat(48)
const JWT_EXPIRE = 10
const REFRESH_EXPIRE = 30

function invalidCode(error: unknown) {
  expect(error).toBeInstanceOf(BusinessException)
  expect((error as BusinessException).getErrorCode()).toBe(Number(ErrorEnum.INVALID_LOGIN.split(':')[0]))
  return true
}

function createService() {
  const jwtService = {
    signAsync: vi.fn(async (payload: { tokenType?: string }) => {
      return payload.tokenType === REFRESH_TOKEN_TYPE
        ? 'new-refresh'
        : 'new-access'
    }),
    verifyAsync: vi.fn(async (token: string, options?: { secret?: string, ignoreExpiration?: boolean }) => {
      if (token === REFRESH) {
        if (options?.secret !== REFRESH_SECRET)
          throw new Error('wrong secret')
        return {
          uuid: '11111111-1111-4111-8111-111111111111',
          tokenType: REFRESH_TOKEN_TYPE,
        }
      }
      if (token === ACCESS) {
        // 访问令牌过期是刷新的正常入口，不带 ignoreExpiration 必须失败
        if (!options?.ignoreExpiration)
          throw new Error('jwt expired')
        return {
          uid: 3,
          pv: 1,
          roles: ['stale'],
        }
      }
      throw new Error('invalid signature')
    }),
  }
  const roleService = {
    getRoleValuesByUser: vi.fn().mockResolvedValue(['admin']),
  }
  const userService = {
    findUserById: vi.fn().mockResolvedValue({ id: 3 }),
    peekPasswordVersion: vi.fn().mockResolvedValue('1'),
  }
  const manager = {
    create: vi.fn((_entity: unknown, data: object) => ({ ...data })),
    save: vi.fn(async (entity: object) => entity),
    delete: vi.fn().mockResolvedValue({ affected: 1 }),
  }
  const dataSource = {
    transaction: vi.fn(async (run: (m: typeof manager) => Promise<unknown>) => run(manager)),
  }
  const redis = {
    exists: vi.fn().mockResolvedValue(0),
    del: vi.fn().mockResolvedValue(1),
  }
  const accessTokenRepository = {
    existsBy: vi.fn(),
    findOne: vi.fn(),
    remove: vi.fn(),
  }
  const refreshTokenRepository = {
    findOne: vi.fn().mockResolvedValue(validRecord()),
    remove: vi.fn(),
  }
  const service = new TokenService(
    jwtService as any,
    roleService as any,
    userService as any,
    dataSource as any,
    redis as any,
    {
      jwtSecret: 'a'.repeat(48),
      jwtExpire: JWT_EXPIRE,
      refreshSecret: REFRESH_SECRET,
      refreshExpire: REFRESH_EXPIRE,
    } as any,
    accessTokenRepository as any,
    refreshTokenRepository as any,
  )

  return {
    service,
    jwtService,
    roleService,
    userService,
    manager,
    dataSource,
    redis,
    refreshTokenRepository,
  }
}

function validRecord() {
  return {
    id: 'refresh-row',
    value: REFRESH,
    expired_at: new Date(Date.now() + 60_000),
    accessToken: {
      id: 'access-row',
      value: ACCESS,
      user: { id: 3 },
    },
  }
}

describe('tokenService refresh rotation', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('rotates a stored refresh token even when the access token is expired', async () => {
    const { service, jwtService, manager, redis, roleService } = createService()

    await expect(service.refreshByRefreshToken(REFRESH)).resolves.toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      uid: 3,
    })

    expect(jwtService.verifyAsync).toHaveBeenCalledWith(REFRESH, {
      secret: REFRESH_SECRET,
      algorithms: ['HS256'],
    })
    expect(jwtService.verifyAsync).toHaveBeenCalledWith(ACCESS, expect.objectContaining({
      ignoreExpiration: true,
      algorithms: ['HS256'],
    }))
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 3,
        pv: 1,
        roles: ['admin'],
        jti: expect.any(String),
      }),
    )
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ tokenType: REFRESH_TOKEN_TYPE }),
      expect.objectContaining({
        secret: REFRESH_SECRET,
        expiresIn: REFRESH_EXPIRE,
        algorithm: 'HS256',
      }),
    )
    expect(roleService.getRoleValuesByUser).toHaveBeenCalledWith(3)
    expect(manager.delete).toHaveBeenNthCalledWith(1, RefreshTokenEntity, { id: 'refresh-row' })
    expect(manager.delete).toHaveBeenNthCalledWith(2, AccessTokenEntity, { id: 'access-row' })
    expect(redis.del).toHaveBeenCalledWith(genOnlineUserKey('access-row'))
  })

  it('rejects a bad signature before touching the database', async () => {
    const { service, dataSource, refreshTokenRepository } = createService()

    await expect(service.refreshByRefreshToken('not-a-jwt')).rejects.toThrow(BusinessException)
    expect(refreshTokenRepository.findOne).not.toHaveBeenCalled()
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a token that verifies but is not a refresh token', async () => {
    const { service, jwtService, dataSource } = createService()
    jwtService.verifyAsync.mockResolvedValueOnce({ uuid: 'x', tokenType: 'access' })

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toThrow(BusinessException)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a signed token that has no stored record', async () => {
    const { service, dataSource, refreshTokenRepository } = createService()
    refreshTokenRepository.findOne.mockResolvedValue(null)

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a record that is already past its stored expiry', async () => {
    const { service, dataSource, refreshTokenRepository } = createService()
    refreshTokenRepository.findOne.mockResolvedValue({
      ...validRecord(),
      expired_at: new Date(Date.now() - 1000),
    })

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a disabled or missing user without consuming the token', async () => {
    const { service, userService, dataSource } = createService()
    userService.findUserById.mockResolvedValue(undefined)

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a password-version mismatch', async () => {
    const { service, userService, dataSource } = createService()
    userService.peekPasswordVersion.mockResolvedValue('2')

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a missing password version instead of reinitializing it', async () => {
    const { service, userService, dataSource } = createService()
    userService.peekPasswordVersion.mockResolvedValue(null)

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('rejects a blacklisted access token', async () => {
    const { service, redis, dataSource } = createService()
    redis.exists.mockResolvedValue(1)

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(redis.exists).toHaveBeenCalledWith(genTokenBlacklistKey(ACCESS))
    expect(dataSource.transaction).not.toHaveBeenCalled()
  })

  it('does not issue a new pair when the refresh token was already consumed', async () => {
    const { service, jwtService, manager, redis } = createService()
    manager.delete.mockResolvedValueOnce({ affected: 0 })

    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
    expect(manager.delete).toHaveBeenCalledTimes(1)
    expect(jwtService.signAsync).not.toHaveBeenCalled()
    expect(redis.del).not.toHaveBeenCalled()
  })

  it('rejects a second use after a successful rotation', async () => {
    const { service, refreshTokenRepository } = createService()
    refreshTokenRepository.findOne
      .mockResolvedValueOnce(validRecord())
      .mockResolvedValueOnce(null)

    await expect(service.refreshByRefreshToken(REFRESH)).resolves.toMatchObject({
      refreshToken: 'new-refresh',
    })
    await expect(service.refreshByRefreshToken(REFRESH)).rejects.toSatisfy(invalidCode)
  })
})
