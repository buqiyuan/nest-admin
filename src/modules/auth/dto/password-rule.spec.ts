import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'

import { PASSWORD_FORMAT_MESSAGE, PASSWORD_PATTERN } from '~/constants/password.constant'
import { PasswordUpdateDto, UserPasswordDto } from '~/modules/user/dto/password.dto'
import { UserDto } from '~/modules/user/dto/user.dto'

import { ResetPasswordDto } from './account.dto'
import { LoginDto, RegisterDto } from './auth.dto'

/** 缺少数字的超长字符串。旧正则会在这里超线性回溯，新规则应立刻失败。 */
const LONG_INVALID_PASSWORD = 'a'.repeat(20_000)

function login(password: string): LoginDto {
  const dto = new LoginDto()
  dto.username = 'admin'
  dto.password = password
  dto.captchaId = 'captcha-id'
  dto.verifyCode = '1234'
  return dto
}

function register(password: string): RegisterDto {
  const dto = new RegisterDto()
  dto.username = 'admin'
  dto.password = password
  dto.lang = 'ZH'
  return dto
}

function reset(password: string): ResetPasswordDto {
  const dto = new ResetPasswordDto()
  dto.accessToken = 'temporary-token'
  dto.password = password
  return dto
}

function updatePassword(newPassword: string, oldPassword = 'a123456'): PasswordUpdateDto {
  const dto = new PasswordUpdateDto()
  dto.oldPassword = oldPassword
  dto.newPassword = newPassword
  return dto
}

function userPassword(password: string): UserPasswordDto {
  const dto = new UserPasswordDto()
  dto.password = password
  return dto
}

/** 用户资料里密码可选，其余必填项给一组能通过校验的值。 */
function user(password?: string): UserDto {
  const dto = new UserDto()
  dto.username = 'admin'
  dto.roleIds = [1]
  dto.status = 1
  if (password !== undefined)
    dto.password = password
  return dto
}

async function constraintOf(dto: object, property: string): Promise<Record<string, string> | undefined> {
  const errors = await validate(dto, { stopAtFirstError: true })
  return errors.find(error => error.property === property)?.constraints
}

describe('password pattern', () => {
  it('accepts 6-16 character passwords that contain a letter and a digit', () => {
    expect(PASSWORD_PATTERN.test('a12345')).toBe(true)
    expect(PASSWORD_PATTERN.test('a123456')).toBe(true)
    expect(PASSWORD_PATTERN.test('A123456')).toBe(true)
    expect(PASSWORD_PATTERN.test(`a1${'b'.repeat(14)}`)).toBe(true)
  })

  it('rejects passwords outside the length or character rules', () => {
    expect(PASSWORD_PATTERN.test('a1234')).toBe(false)
    expect(PASSWORD_PATTERN.test(`a1${'b'.repeat(15)}`)).toBe(false)
    expect(PASSWORD_PATTERN.test('abcdef')).toBe(false)
    expect(PASSWORD_PATTERN.test('123456')).toBe(false)
    expect(PASSWORD_PATTERN.test('a123 56')).toBe(false)
  })

  it('rejects a very long non-matching password without super-linear backtracking', () => {
    const started = performance.now()
    expect(PASSWORD_PATTERN.test(LONG_INVALID_PASSWORD)).toBe(false)
    expect(performance.now() - started).toBeLessThan(50)
  })
})

describe('password dto validation', () => {
  it('accepts a normal login password and rejects ones that break the rule', async () => {
    await expect(validate(login('a123456'))).resolves.toEqual([])

    const tooLong = await constraintOf(login(`a1${'b'.repeat(15)}`), 'password')
    expect(tooLong).toEqual({ maxLength: PASSWORD_FORMAT_MESSAGE })

    const noDigit = await constraintOf(login('abcdef'), 'password')
    expect(noDigit).toEqual({ matches: PASSWORD_FORMAT_MESSAGE })

    const noLetter = await constraintOf(login('123456'), 'password')
    expect(noLetter).toEqual({ matches: PASSWORD_FORMAT_MESSAGE })

    const tooShort = await constraintOf(login('a1234'), 'password')
    expect(tooShort).toEqual({ minLength: PASSWORD_FORMAT_MESSAGE })

    const spaced = await constraintOf(login('a123 56'), 'password')
    expect(spaced).toEqual({ matches: PASSWORD_FORMAT_MESSAGE })
  })

  it('rejects an overlong login password even when every constraint runs', async () => {
    const started = performance.now()
    const errors = await validate(login(LONG_INVALID_PASSWORD))
    expect(performance.now() - started).toBeLessThan(100)
    expect(errors.some(error => error.property === 'password')).toBe(true)
    expect(PASSWORD_PATTERN.test(`a1${'a'.repeat(20_000)}`)).toBe(false)
  })

  it('uses the same rule for register, reset, and password changes', async () => {
    await expect(validate(register('a123456'))).resolves.toEqual([])
    await expect(validate(reset('a123456'))).resolves.toEqual([])
    await expect(validate(updatePassword('b123456'))).resolves.toEqual([])
    await expect(validate(userPassword('b123456'))).resolves.toEqual([])
    await expect(validate(user())).resolves.toEqual([])
    await expect(validate(user('b123456'))).resolves.toEqual([])

    expect(await constraintOf(register(`a1${'b'.repeat(15)}`), 'password')).toEqual({ maxLength: PASSWORD_FORMAT_MESSAGE })
    expect(await constraintOf(reset(`a1${'b'.repeat(15)}`), 'password')).toEqual({ maxLength: PASSWORD_FORMAT_MESSAGE })
    expect(await constraintOf(updatePassword(`a1${'b'.repeat(15)}`), 'newPassword')).toEqual({ maxLength: PASSWORD_FORMAT_MESSAGE })
    expect(await constraintOf(userPassword(`a1${'b'.repeat(15)}`), 'password')).toEqual({ maxLength: '密码格式不正确' })
    expect(await constraintOf(user(`a1${'b'.repeat(15)}`), 'password')).toEqual({ maxLength: PASSWORD_FORMAT_MESSAGE })

    // 旧密码沿用原有 6–20 位限制，避免已有较长密码无法提交
    await expect(validate(updatePassword('b123456', 'a1234567890123456789'))).resolves.toEqual([])
    const tooLongOldPassword = await constraintOf(updatePassword('b123456', 'a'.repeat(21)), 'oldPassword')
    expect(tooLongOldPassword?.maxLength).toEqual('oldPassword must be shorter than or equal to 20 characters')
  })
})
