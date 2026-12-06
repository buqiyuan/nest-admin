/**
 * 登录、注册和改密共用的密码规则。
 *
 * 要求 6–16 位、不含空白，并且同时包含字母和数字，与注册接口原有的长度上限一致。
 * 正则把长度写进 `\S{6,16}`，且不使用前导 `\S*`：
 * 前导 `\S*` 再叠加前瞻里的 `\S*`，会在「很长、又缺少数字或字母」的字符串上超线性回溯，拖住事件循环。
 */
export const PASSWORD_MIN_LENGTH = 6

export const PASSWORD_MAX_LENGTH = 16

export const PASSWORD_PATTERN = /^(?=\S*\d)(?=\S*[A-Z])\S{6,16}$/i

/** 校验失败时返回的说明，与原有改密文案一致 */
export const PASSWORD_FORMAT_MESSAGE = '密码必须包含数字、字母，长度为6-16'
