import { Logger, NotFoundException } from '@nestjs/common'
import { EntityNotFoundError, QueryFailedError } from 'typeorm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'

import { AllExceptionsFilter } from './any-exception.filter'

function respond(exception: unknown) {
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  }
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ originalUrl: '/api/test' }),
      getResponse: () => response,
    }),
  }
  new AllExceptionsFilter().catch(exception, host as any)
  return { status: response.status.mock.calls[0][0], body: response.json.mock.calls[0][0] }
}

describe('allExceptionsFilter', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
  })

  it('returns business errors with HTTP 200 and the business code', () => {
    expect(respond(new BusinessException(ErrorEnum.ROLE_HAS_ASSOCIATED_USERS))).toEqual({
      status: 200,
      body: { code: 1008, message: '该角色存在关联用户，请先删除关联用户', data: null },
    })
  })

  it('turns a duplicate-key race into "data already exists" instead of a 500', () => {
    const error = new QueryFailedError('INSERT INTO sys_role ...', [], Object.assign(new Error('dup'), { code: '23505' }))
    expect(respond(error)).toEqual({
      status: 200,
      body: { code: 1024, message: '数据已存在，请勿重复提交', data: null },
    })
  })

  it('turns *OrFail lookups into "resource not found"', () => {
    expect(respond(new EntityNotFoundError('DictTypeEntity', { id: 9 })).body.code).toBe(1107)
  })

  it('keeps the HTTP status of framework exceptions', () => {
    expect(respond(new NotFoundException('nope'))).toMatchObject({
      status: 404,
      body: { code: 404, message: 'nope' },
    })
  })

  it('never leaks SQL from other database errors outside development', () => {
    const { status, body } = respond(new QueryFailedError('SELECT secret FROM t', [], new Error('syntax error')))
    expect(status).toBe(500)
    expect(body.message).toBe('服务繁忙，请稍后再试')
  })
})
