import { describe, expect, it } from 'vitest'

import { getRouterWhiteList } from './app.config'

describe('getRouterWhiteList', () => {
  it('lets captcha, login and refresh through without an access token', () => {
    expect(getRouterWhiteList('api')).toEqual([
      '/api/auth/captcha/img',
      '/api/auth/login',
      '/api/auth/refresh',
    ])
  })

  it('omits the prefix when the app is mounted at the root', () => {
    expect(getRouterWhiteList('')).toEqual([
      '/auth/captcha/img',
      '/auth/login',
      '/auth/refresh',
    ])
  })
})
