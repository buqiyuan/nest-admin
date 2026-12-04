import { beforeEach, describe, expect, it, vi } from 'vitest'

import { genAuthTokenKey } from '~/helper/genRedisKey'

import { AuthService } from './auth.service'

/**
 * 登录和刷新只检查返回给客户端的令牌对，以及单端登录用的 Redis 记录。
 * 签名和吊销规则在 TokenService 的单测里。
 */
function createService() {
  const redis = {
    set: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
  }
  const userService = {
    findUserByUserName: vi.fn(),
    verifyPassword: vi.fn(),
    getPasswordVersion: vi.fn(),
  }
  const roleService = {
    getRoleValuesByUser: vi.fn(),
  }
  const tokenService = {
    generateAccessToken: vi.fn(),
    refreshByRefreshToken: vi.fn(),
  }
  const loginLogService = {
    create: vi.fn().mockResolvedValue(undefined),
  }
  const service = new AuthService(
    redis as any,
    {} as any,
    roleService as any,
    userService as any,
    loginLogService as any,
    tokenService as any,
    {
      jwtExpire: 86400,
      refreshExpire: 2592000,
      jwtSecret: 'x',
      refreshSecret: 'y',
    } as any,
    { multiDeviceLogin: false } as any,
  )

  return {
    service,
    redis,
    userService,
    roleService,
    tokenService,
    loginLogService,
  }
}

describe('authService token pair', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('returns both tokens from login', async () => {
    const { service, redis, userService, roleService, tokenService, loginLogService } = createService()
    userService.findUserByUserName.mockResolvedValue({ id: 4 })
    userService.verifyPassword.mockResolvedValue(true)
    userService.getPasswordVersion.mockResolvedValue(1)
    roleService.getRoleValuesByUser.mockResolvedValue(['admin'])
    tokenService.generateAccessToken.mockResolvedValue({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    })
    vi.spyOn(service, 'refreshPermissionsCache').mockResolvedValue([])

    await expect(service.login('admin', 'a123456', '127.0.0.1', 'vitest')).resolves.toEqual({
      token: 'access-1',
      refreshToken: 'refresh-1',
    })
    expect(redis.set).toHaveBeenCalledWith(genAuthTokenKey(4), 'access-1', 'EX', 86400)
    expect(loginLogService.create).toHaveBeenCalledWith(4, '127.0.0.1', 'vitest')
  })

  it('stores the rotated access token as the latest session', async () => {
    const { service, redis, tokenService } = createService()
    tokenService.refreshByRefreshToken.mockResolvedValue({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      uid: 7,
    })

    await expect(service.refresh('refresh-1')).resolves.toEqual({
      token: 'access-2',
      refreshToken: 'refresh-2',
    })
    expect(redis.set).toHaveBeenCalledWith(genAuthTokenKey(7), 'access-2', 'EX', 86400)
  })
})
