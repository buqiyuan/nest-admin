import { HttpException, HttpStatus } from '@nestjs/common'

import { ErrorEnum } from '~/constants/error-code.constant'

/**
 * 业务异常：HTTP 状态码固定 200，由响应体里的 code 区分业务错误。
 * 只接受 ErrorEnum（"业务码:提示文案"），保证每个业务错误都有稳定的错误码，调用方可以据此分支处理。
 */
export class BusinessException extends HttpException {
  /** 业务码；Nest 12 的 HttpException 已占用 errorCode（字符串）字段 */
  private readonly bizCode: number

  /**
   * @param error 错误码
   * @param message 覆盖默认文案，用于同一错误码下给出更具体的提示（例如指明哪个字段重复）
   */
  constructor(error: ErrorEnum, message?: string) {
    const separatorIndex = error.indexOf(':')
    const code = Number(error.slice(0, separatorIndex))

    super({ code, message: message ?? error.slice(separatorIndex + 1) }, HttpStatus.OK)
    this.bizCode = code
  }

  getErrorCode(): number {
    return this.bizCode
  }
}

export { BusinessException as BizException }
