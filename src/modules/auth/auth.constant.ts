export const PUBLIC_KEY = '__public_key__'

export const PERMISSION_KEY = '__permission_key__'

export const RESOURCE_KEY = '__resource_key__'

export const ALLOW_ANON_KEY = '__allow_anon_permission_key__'

/** 刷新令牌 JWT 的 tokenType。访问令牌没有该声明，不能拿来换新令牌。 */
export const REFRESH_TOKEN_TYPE = 'refresh'

export const Roles = {
  ADMIN: 'admin',
  USER: 'user',
  // GUEST: 'guest',
} as const

export type Role = (typeof Roles)[keyof typeof Roles]
