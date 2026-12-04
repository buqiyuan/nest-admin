import { HttpException, HttpStatus } from '@nestjs/common'

import { ErrorEnum } from '~/constants/error-code.constant'
import { RESPONSE_SUCCESS_CODE } from '~/constants/response.constant'

/**
 * 业务异常：HTTP 状态码固定 200，由响应体里的 code 区分业务错误。
 * ErrorEnum 的取值格式为 "业务码:提示文案"，普通字符串则使用成功码。
 */
export class BusinessException extends HttpException {
  /** 业务码；Nest 12 的 HttpException 已占用 errorCode（字符串）字段 */
  private readonly bizCode: number

  constructor(error: ErrorEnum | string) {
    const separatorIndex = error.indexOf(':')
    const code = separatorIndex === -1
      ? RESPONSE_SUCCESS_CODE
      : Number(error.slice(0, separatorIndex))
    const message = separatorIndex === -1
      ? error
      : error.slice(separatorIndex + 1)

    super({ code, message }, HttpStatus.OK)
    this.bizCode = code
  }

  getErrorCode(): number {
    return this.bizCode
  }
}

export { BusinessException as BizException }
