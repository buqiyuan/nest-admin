import { QueryFailedError } from 'typeorm'
import { describe, expect, it, vi } from 'vitest'

import { BusinessException } from '~/common/exceptions/biz.exception'

import { assertUnique, containing, isUniqueViolation } from './query.util'

describe('containing', () => {
  it('builds a case-insensitive contains match', () => {
    const operator = containing('Admin')
    expect(operator.type).toBe('ilike')
    expect(operator.value).toBe('%Admin%')
  })

  it('escapes LIKE wildcards so user input matches literally', () => {
    expect(containing('100%_a\\b').value).toBe('%100\\%\\_a\\\\b%')
  })
})

describe('assertUnique', () => {
  const createRepository = (exists: boolean) => ({
    exists: vi.fn().mockResolvedValue(exists),
  })

  it('passes when no other row has the value', async () => {
    const repository = createRepository(false)
    await expect(assertUnique(repository as any, { name: 'a' }, 'dup')).resolves.toBeUndefined()
  })

  it('throws a business error carrying the field-specific message', async () => {
    const repository = createRepository(true)
    const error = await assertUnique(repository as any, { name: 'a' }, '已存在相同名称的字典').catch(e => e)

    expect(error).toBeInstanceOf(BusinessException)
    expect(error.getErrorCode()).toBe(1024)
    expect(error.message).toBe('已存在相同名称的字典')
  })

  it('excludes the record being edited', async () => {
    const repository = createRepository(false)
    await assertUnique(repository as any, { name: 'a' }, 'dup', 7)

    const { where } = repository.exists.mock.calls[0][0]
    expect(where.name).toBe('a')
    expect(where.id.type).toBe('not')
    expect(where.id.value).toBe(7)
  })

  it('skips the check for fields a partial update did not send', async () => {
    const repository = createRepository(true)
    await assertUnique(repository as any, { name: undefined }, 'dup')
    expect(repository.exists).not.toHaveBeenCalled()
  })
})

describe('isUniqueViolation', () => {
  const queryError = (code: string) => new QueryFailedError('INSERT ...', [], Object.assign(new Error('dup'), { code }))

  it.each(['ER_DUP_ENTRY', '23505'])('recognizes driver code %s', (code) => {
    expect(isUniqueViolation(queryError(code))).toBe(true)
  })

  it('ignores other database errors and non-query errors', () => {
    expect(isUniqueViolation(queryError('23503'))).toBe(false)
    expect(isUniqueViolation(new Error('boom'))).toBe(false)
  })
})
