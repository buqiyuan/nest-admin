import { z } from 'zod'

export const isDev = process.env.NODE_ENV === 'development'

const ENV_BOOLEAN_TRUE = new Set(['true', '1'])
const ENV_BOOLEAN_FALSE = new Set(['false', '0'])

/**
 * 去掉环境变量值外围的空白，以及部署工具可能保留下来的一层或两层引号。
 * `docker run --env-file` 会把 `IS_DEMO="false"` 原样传成 `"false"`（含引号字符）。
 */
function unwrapEnvValue(raw: string): string {
  let value = raw.trim()

  for (let i = 0; i < 2; i++) {
    const quote = value[0]
    const wrapped = (quote === '"' || quote === '\'')
      && value.length >= 2
      && value.endsWith(quote)
    if (!wrapped)
      break

    value = value.slice(1, -1).trim()
  }

  return value
}

/**
 * 解析布尔环境变量。
 * 关闭：false / 0 / "false" / "0"（大小写不敏感，允许首尾空白和最多两层引号）。
 * 开启：true / 1 / "true" / "1"，以及其它非 0 数字。
 * 不能用 Boolean(JSON.parse())：JSON.parse('"false"') 得到字符串 "false"，
 * Boolean("false") === true，会把本应关闭的开关打开。
 */
export function parseEnvBoolean(raw: string): boolean | undefined {
  const value = unwrapEnvValue(raw)
  const normalized = value.toLowerCase()

  if (ENV_BOOLEAN_TRUE.has(normalized))
    return true
  if (ENV_BOOLEAN_FALSE.has(normalized))
    return false

  try {
    const parsed = JSON.parse(value)
    if (typeof parsed === 'boolean')
      return parsed
    if (typeof parsed === 'number')
      return parsed !== 0 && !Number.isNaN(parsed)
    if (parsed === null)
      return false
    if (typeof parsed === 'string') {
      const inner = unwrapEnvValue(parsed).toLowerCase()
      if (ENV_BOOLEAN_TRUE.has(inner))
        return true
      if (ENV_BOOLEAN_FALSE.has(inner))
        return false
    }
  }
  catch {
    // 留给调用方抛出统一错误
  }

  return undefined
}

/**
 * 运行时读取布尔开关（如 IS_DEMO），每次调用都读当前 process.env，便于部署后热切换与单测覆盖。
 */
export function envBoolean(key: string, defaultValue: boolean = false) {
  const value = process.env[key]
  if (typeof value === 'undefined')
    return defaultValue

  const parsed = parseEnvBoolean(value)
  if (parsed === undefined)
    throw new Error(`${key} environment variable is not a boolean`)

  return parsed
}

/** 未设置或只有空白都视为未配置，交给默认值处理 */
function blankToUndefined(value: unknown) {
  return typeof value === 'string' && value.trim() === ''
    ? undefined
    : value
}

/** 字符串变量：未设置时使用默认值 */
export function zEnvString(defaultValue = '') {
  return z.string().optional().transform(value => value ?? defaultValue)
}

/** 整数变量：未设置或为空时使用默认值，非整数直接校验失败 */
export function zEnvInt(defaultValue: number) {
  return z.preprocess(blankToUndefined, z.coerce.number().int().default(defaultValue))
}

/** 布尔变量：沿用 parseEnvBoolean 的宽松语义（兼容部署工具残留的引号） */
export function zEnvBoolean(defaultValue: boolean) {
  return z.string().optional().transform((value, ctx) => {
    if (typeof value === 'undefined')
      return defaultValue

    const parsed = parseEnvBoolean(value)
    if (parsed === undefined) {
      ctx.addIssue({ code: 'custom', message: 'is not a boolean' })
      return z.NEVER
    }
    return parsed
  })
}

/**
 * 按 schema 解析环境变量。失败时一次性列出全部非法变量，错误信息不回显变量值，避免泄露密钥。
 */
export function parseEnv<T extends z.ZodType>(schema: T, source: Record<string, unknown> = process.env): z.output<T> {
  const result = schema.safeParse(source)
  if (result.success)
    return result.data

  const details = result.error.issues
    .map(issue => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')
  throw new Error(`Invalid environment variables:\n${details}`)
}
