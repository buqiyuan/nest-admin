/** 判断是否外链 */
export function isExternal(path: string): boolean {
  return /^(?:https?:|mailto:|tel:)/.test(path)
}

/**
 * 判断是否为空：null / undefined、空字符串、空数组、空 Map / Set、没有自有属性的对象。
 * 与 lodash 不同，数字、布尔值不视为空。
 */
export function isEmpty(value: unknown): boolean {
  if (value == null)
    return true
  if (typeof value === 'string' || Array.isArray(value))
    return value.length === 0
  if (value instanceof Map || value instanceof Set)
    return value.size === 0
  if (typeof value === 'object')
    return Object.keys(value).length === 0
  return false
}
