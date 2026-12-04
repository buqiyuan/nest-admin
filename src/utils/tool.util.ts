import { createHash, randomInt, randomUUID } from 'node:crypto'

const ALPHANUMERIC = '1234567890qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM'

export function generateUUID(): string {
  return randomUUID()
}

/**
 * 生成指定长度的随机字符串（基于 CSPRNG，可用于验证码、盐值等安全场景）
 */
export function generateRandomValue(length: number, alphabet = ALPHANUMERIC): string {
  let value = ''
  for (let i = 0; i < length; i++)
    value += alphabet[randomInt(alphabet.length)]
  return value
}

export function hashString(str: string): string {
  return createHash('sha256').update(str).digest('hex')
}

export const uniqueSlash = (path: string) => path.replace(/(https?:\/)|(\/)+/g, '$1$2')
