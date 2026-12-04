/**
 * 对着本机隔离的 MySQL / Redis 和已启动的 API 走刷新令牌。
 * 默认跳过，避免 `pnpm test` 依赖外部进程。
 *
 * 前置：复制并填写 .env.development（JWT_EXPIRE 设为 1–15 秒），启动 API 后再执行
 * LIVE_AUTH_TEST=1 pnpm exec vitest run test/auth-refresh.live.spec.ts
 */
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import Redis from 'ioredis'
import mysql from 'mysql2/promise'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { hashPassword } from '~/utils/crypto.util'

const enabled = process.env.LIVE_AUTH_TEST === '1'

interface EnvFile {
  APP_PORT: string
  JWT_EXPIRE: string
  JWT_SECRET: string
  REFRESH_TOKEN_SECRET: string
  DB_HOST: string
  DB_PORT: string
  DB_USERNAME: string
  DB_PASSWORD: string
  DB_DATABASE: string
  REDIS_HOST: string
  REDIS_PORT: string
  REDIS_PASSWORD: string
  REDIS_DB: string
}

interface TokenPair {
  token: string
  refreshToken: string
}

interface ApiResult {
  status: number
  body: {
    code?: number
    message?: string
    data?: any
  }
}

function loadEnvFile(): EnvFile {
  const text = readFileSync(path.resolve(process.cwd(), '.env.development'), 'utf8')
  const env: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#'))
      continue
    const eq = trimmed.indexOf('=')
    if (eq === -1)
      continue
    let value = trimmed.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith('\'') && value.endsWith('\'')))
      value = value.slice(1, -1)
    env[trimmed.slice(0, eq).trim()] = value
  }
  return env as unknown as EnvFile
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** 测试里自己签一个 HS256，用来制造过期或未入库的刷新令牌。 */
function signJwt(payload: Record<string, unknown>, secret: string) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const data = `${header}.${body}`
  const signature = createHmac('sha256', secret).update(data).digest('base64url')
  return `${data}.${signature}`
}

describe.skipIf(!enabled)('auth refresh token against local MySQL and Redis', () => {
  const env = enabled
    ? loadEnvFile()
    : {} as EnvFile
  const base = `http://127.0.0.1:${env.APP_PORT || 7011}`
  const usernames = [
    'refresh_user',
    'refresh_admin',
    'refresh_victim',
    'refresh_status',
    'refresh_expiry',
    'refresh_password',
  ]
  const password = 'a123456'
  let db: mysql.Pool
  let redis: Redis
  const userIds = new Map<string, number>()

  async function flushThrottle() {
    let cursor = '0'
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', 'm-shop:throttler:*', 'COUNT', 200)
      cursor = next
      if (keys.length)
        await redis.del(...keys)
    } while (cursor !== '0')
  }

  async function api(method: string, path: string, body?: unknown, token?: string): Promise<ApiResult> {
    await flushThrottle()
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined)
      headers['Content-Type'] = 'application/json'
    if (token)
      headers.Authorization = `Bearer ${token}`
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text
        ? JSON.parse(text)
        : {},
    }
  }

  async function login(username: string, plain = password): Promise<TokenPair> {
    const captcha = await api('GET', '/api/auth/captcha/img?width=100&height=50')
    expect(captcha.status).toBe(200)
    const captchaId = captcha.body.data.id as string
    const verifyCode = await redis.get(`captcha:img:${captchaId}`)
    expect(verifyCode).toBeTruthy()

    const result = await api('POST', '/api/auth/login', {
      username,
      password: plain,
      captchaId,
      verifyCode,
    })
    expect(result.status).toBe(201)
    expect(result.body).toMatchObject({
      code: 200,
      message: 'success',
    })
    expect(result.body.data.token).toEqual(expect.any(String))
    expect(result.body.data.refreshToken).toEqual(expect.any(String))
    expect(result.body.data.refreshToken.length).toBeLessThanOrEqual(500)
    return result.body.data
  }

  function expectRejected(result: ApiResult) {
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({
      code: 1101,
      message: '登录无效，请重新登录',
      data: null,
    })
  }

  beforeAll(async () => {
    db = mysql.createPool({
      host: env.DB_HOST,
      port: Number(env.DB_PORT),
      user: env.DB_USERNAME,
      password: env.DB_PASSWORD,
      database: env.DB_DATABASE,
    })
    redis = new Redis({
      host: env.REDIS_HOST,
      port: Number(env.REDIS_PORT),
      password: env.REDIS_PASSWORD || undefined,
      db: Number(env.REDIS_DB || 0),
    })

    const deadline = Date.now() + 60_000
    let last = 'not started'
    let readyOk = false
    while (Date.now() < deadline) {
      try {
        const ready = await fetch(`${base}/api/health/ready`)
        if (ready.ok) {
          readyOk = true
          break
        }
        last = `${ready.status} ${await ready.text()}`
      }
      catch (error) {
        last = error instanceof Error
          ? error.message
          : String(error)
      }
      await sleep(1000)
    }
    if (!readyOk)
      throw new Error(`API 未就绪：${last}`)

    const hashed = await hashPassword(password)
    const names = usernames.map(() => '?').join(', ')
    await db.query(
      `DELETE ur FROM sys_user_roles ur
       INNER JOIN sys_user u ON u.id = ur.user_id
       WHERE u.username IN (${names})`,
      usernames,
    )
    await db.query(`DELETE FROM sys_user WHERE username IN (${names})`, usernames)

    const [roleRows] = await db.query<mysql.RowDataPacket[]>(
      'SELECT id FROM sys_role WHERE value = ? LIMIT 1',
      ['admin'],
    )
    let roleId = roleRows[0]?.id as number | undefined
    if (!roleId) {
      const [inserted] = await db.query<mysql.ResultSetHeader>(
        'INSERT INTO sys_role (name, value, remark, status, `default`, created_at, updated_at) VALUES (?, ?, ?, 1, 0, NOW(6), NOW(6))',
        ['刷新测试管理员', 'admin', 'live refresh test'],
      )
      roleId = inserted.insertId
    }

    for (const username of usernames) {
      const [inserted] = await db.query<mysql.ResultSetHeader>(
        `INSERT INTO sys_user (username, password, psalt, status, created_at, updated_at)
         VALUES (?, ?, '', 1, NOW(6), NOW(6))`,
        [username, hashed],
      )
      userIds.set(username, inserted.insertId)
    }
    await db.query(
      'INSERT INTO sys_user_roles (user_id, role_id) VALUES (?, ?)',
      [
        userIds.get('refresh_admin'),
        roleId,
      ],
    )
  }, 120_000)

  afterAll(async () => {
    await redis?.quit()
    await db?.end()
  })

  it('login returns an access token and a refresh token', async () => {
    const pair = await login('refresh_user')
    expect(pair.token).not.toBe(pair.refreshToken)

    const anonymous = await api('GET', '/api/account/profile')
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.code).toBe(401)

    const profile = await api('GET', '/api/account/profile', undefined, pair.token)
    expect(profile.status).toBe(200)
    expect(profile.body.code).toBe(200)
    expect(profile.body.data.username).toBe('refresh_user')

    const refreshAsAccess = await api('GET', '/api/account/profile', undefined, pair.refreshToken)
    expectRejected(refreshAsAccess)
  })

  it('refreshes without an access token and rejects the rotated refresh token', async () => {
    const pair = await login('refresh_user')
    const first = await api('POST', '/api/auth/refresh', {
      refreshToken: pair.refreshToken,
    }, 'this-access-token-is-not-valid')
    expect(first.status).toBe(200)
    expect(first.body.code).toBe(200)
    expect(first.body.data.token).not.toBe(pair.token)
    expect(first.body.data.refreshToken).not.toBe(pair.refreshToken)

    const oldAccess = await api('GET', '/api/account/profile', undefined, pair.token)
    expectRejected(oldAccess)
    const newAccess = await api('GET', '/api/account/profile', undefined, first.body.data.token)
    expect(newAccess.status).toBe(200)
    expect(newAccess.body.data.username).toBe('refresh_user')

    const replay = await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken })
    expectRejected(replay)
    const again = await api('POST', '/api/auth/refresh', { refreshToken: first.body.data.refreshToken })
    expect(again.status).toBe(200)
    expect(again.body.code).toBe(200)

    const [rows] = await db.query<mysql.RowDataPacket[]>(
      'SELECT COUNT(*) AS total FROM user_refresh_tokens WHERE value = ?',
      [pair.refreshToken],
    )
    expect(Number(rows[0].total)).toBe(0)
  })

  it('rejects invalid, forged and already-expired refresh tokens', async () => {
    const pair = await login('refresh_expiry')
    const missing = await api('POST', '/api/auth/refresh', {})
    expect(missing.status).toBe(422)
    expect(missing.body).toMatchObject({
      code: 422,
      message: 'refreshToken 不能为空',
      data: null,
    })
    const blank = await api('POST', '/api/auth/refresh', { refreshToken: '' })
    expect(blank.status).toBe(422)
    expect(blank.body.message).toBe('refreshToken 不能为空')

    const garbage = await api('POST', '/api/auth/refresh', { refreshToken: 'not-a-jwt' })
    expectRejected(garbage)

    const accessAsRefresh = await api('POST', '/api/auth/refresh', { refreshToken: pair.token })
    expectRejected(accessAsRefresh)

    const forged = signJwt({
      uuid: '33333333-3333-4333-8333-333333333333',
      tokenType: 'refresh',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 600,
    }, env.REFRESH_TOKEN_SECRET)
    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: forged }))

    const wrongSecret = signJwt({
      uuid: '44444444-4444-4444-8444-444444444444',
      tokenType: 'refresh',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 600,
    }, 's'.repeat(48))
    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: wrongSecret }))

    await db.query(
      'UPDATE user_refresh_tokens SET expired_at = ? WHERE value = ?',
      [
        new Date('2000-01-01T00:00:00Z'),
        pair.refreshToken,
      ],
    )
    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken }))

    const now = Math.floor(Date.now() / 1000)
    const expiredJwt = signJwt({
      uuid: '55555555-5555-4555-8555-555555555555',
      tokenType: 'refresh',
      iat: now - 120,
      exp: now - 30,
    }, env.REFRESH_TOKEN_SECRET)
    await db.query(
      'UPDATE user_refresh_tokens SET value = ?, expired_at = ? WHERE value = ?',
      [
        expiredJwt,
        new Date(Date.now() + 60_000),
        pair.refreshToken,
      ],
    )
    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: expiredJwt }))
  })

  it('lets only one of two concurrent refreshes succeed', async () => {
    const pair = await login('refresh_user')
    await flushThrottle()
    const [left, right] = await Promise.all([
      api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken }),
      api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken }),
    ])
    const results = [left, right]
    const succeeded = results.filter(item => item.status === 200 && item.body.code === 200)
    const rejected = results.filter(item => item.body.code === 1101)
    expect(succeeded).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    const profile = await api('GET', '/api/account/profile', undefined, succeeded[0].body.data.token)
    expect(profile.body.code).toBe(200)
  })

  it('refreshes after the access token itself has expired', async () => {
    const accessTtl = Number(env.JWT_EXPIRE)
    expect(accessTtl).toBeGreaterThanOrEqual(1)
    expect(accessTtl).toBeLessThanOrEqual(15)

    const pair = await login('refresh_user')
    await sleep((accessTtl + 2) * 1000)

    const expiredAccess = await api('GET', '/api/account/profile', undefined, pair.token)
    expectRejected(expiredAccess)

    const refreshed = await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken })
    expect(refreshed.status).toBe(200)
    expect(refreshed.body.code).toBe(200)
    const profile = await api('GET', '/api/account/profile', undefined, refreshed.body.data.token)
    expect(profile.body.code).toBe(200)
    expect(profile.body.data.username).toBe('refresh_user')
  }, 20_000)

  it('rejects refresh tokens after a password change', async () => {
    const pair = await login('refresh_password')
    const changed = await api('POST', '/api/account/password', {
      oldPassword: password,
      newPassword: 'b123456',
    }, pair.token)
    expect(changed.status).toBe(201)
    expect(changed.body.code).toBe(200)

    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken }))
    expectRejected(await api('GET', '/api/account/profile', undefined, pair.token))

    const [rows] = await db.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(*) AS total
       FROM user_refresh_tokens rt
       INNER JOIN user_access_tokens at ON at.id = rt.accessTokenId
       WHERE at.user_id = ?`,
      [
        userIds.get('refresh_password'),
      ],
    )
    expect(Number(rows[0].total)).toBe(0)

    const pv = await redis.get(`auth:passwordVersion:${userIds.get('refresh_password')}`)
    expect(Number(pv)).toBeGreaterThanOrEqual(2)

    const next = await login('refresh_password', 'b123456')
    const profile = await api('GET', '/api/account/profile', undefined, next.token)
    expect(profile.body.data.username).toBe('refresh_password')
  })

  it('rejects refresh when the account is disabled, even if the row is still stored', async () => {
    const pair = await login('refresh_status')
    await db.query('UPDATE sys_user SET status = 0 WHERE id = ?', [
      userIds.get('refresh_status'),
    ])

    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken }))
    expectRejected(await api('GET', '/api/account/profile', undefined, pair.token))

    await db.query('UPDATE sys_user SET status = 1 WHERE id = ?', [
      userIds.get('refresh_status'),
    ])
    const refreshed = await api('POST', '/api/auth/refresh', { refreshToken: pair.refreshToken })
    expect(refreshed.status).toBe(200)
    expect(refreshed.body.code).toBe(200)
  })

  it('revokes issued tokens when an admin disables the account', async () => {
    const victim = await login('refresh_victim')
    const admin = await login('refresh_admin')
    const disabled = await api('PUT', `/api/system/users/${userIds.get('refresh_victim')}`, {
      status: 0,
    }, admin.token)
    expect(disabled.status).toBe(200)
    expect(disabled.body.code).toBe(200)

    expectRejected(await api('POST', '/api/auth/refresh', { refreshToken: victim.refreshToken }))
    expectRejected(await api('GET', '/api/account/profile', undefined, victim.token))

    const [rows] = await db.query<mysql.RowDataPacket[]>(
      'SELECT COUNT(*) AS total FROM user_access_tokens WHERE user_id = ?',
      [
        userIds.get('refresh_victim'),
      ],
    )
    expect(Number(rows[0].total)).toBe(0)
  })
})
