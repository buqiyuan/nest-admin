import { createHash, randomBytes, scrypt, ScryptOptions, timingSafeEqual } from 'node:crypto'

/**
 * scrypt 参数取 OWASP 推荐的等价组合之一（N=2^15, r=8, p=3），单次计算约占 32 MiB 内存。
 * 参数随哈希一起存储，日后调整参数时旧哈希仍可校验，并在下次登录时自动升级。
 */
const SCRYPT_PARAMS = { N: 2 ** 15, r: 8, p: 3 } as const
const SCRYPT_KEY_LENGTH = 64
// Node 默认只给 32 MiB。上面这组参数的内存刚好顶满，再紧一点就会报 memory limit exceeded。
const SCRYPT_MAXMEM = 64 * 1024 * 1024
const SCRYPT_PREFIX = 'scrypt'

function scryptAsync(password: string, salt: Buffer, keyLength: number, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (err, key) => (err
      ? reject(err)
      : resolve(key)))
  })
}

export function md5(str: string) {
  return createHash('md5').update(str).digest('hex')
}

/**
 * 生成密码哈希，格式：scrypt$N$r$p$salt$hash（salt / hash 为 base64url）
 */
export async function hashPassword(password: string): Promise<string> {
  const { N, r, p } = SCRYPT_PARAMS
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, SCRYPT_KEY_LENGTH, { N, r, p, maxmem: SCRYPT_MAXMEM })
  return [
    SCRYPT_PREFIX,
    N,
    r,
    p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$')
}

export interface PasswordVerifyResult {
  valid: boolean
  /** 校验通过但存储格式或参数已过时，调用方应使用明文重新生成哈希并保存 */
  needsRehash: boolean
}

/**
 * 校验密码。兼容历史数据：旧版本存储的是 md5(password + psalt)。
 */
export async function verifyPassword(password: string, stored: string, legacySalt?: string): Promise<PasswordVerifyResult> {
  if (!stored)
    return { valid: false, needsRehash: false }

  if (!stored.startsWith(`${SCRYPT_PREFIX}$`)) {
    const valid = safeEqual(md5(`${password}${legacySalt ?? ''}`), stored)
    return { valid, needsRehash: valid }
  }

  const [, n, r, p, saltText, keyText] = stored.split('$')
  const params = {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  }
  if (!saltText || !keyText || Object.values(params).some(v => !Number.isInteger(v) || v <= 0))
    return { valid: false, needsRehash: false }

  const expected = Buffer.from(keyText, 'base64url')
  const actual = await scryptAsync(password, Buffer.from(saltText, 'base64url'), expected.length, { ...params, maxmem: SCRYPT_MAXMEM })
  const valid = expected.length === actual.length && timingSafeEqual(expected, actual)
  const outdated = params.N !== SCRYPT_PARAMS.N || params.r !== SCRYPT_PARAMS.r || params.p !== SCRYPT_PARAMS.p
  return { valid, needsRehash: valid && outdated }
}

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  // 长度不同时 timingSafeEqual 会直接抛错，所以先比长度。
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}
