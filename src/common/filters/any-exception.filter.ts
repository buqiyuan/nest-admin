import type { NodeRequest, NodeResponse } from '@nestjs/platform-node'
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { EntityNotFoundError, QueryFailedError } from 'typeorm'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'

import { isDev } from '~/global/env'
import { isUniqueViolation } from '~/shared/database/query.util'

interface ErrorLike {
  readonly status?: number
  readonly statusCode?: number
  readonly message?: string
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name)

  catch(exception: unknown, host: ArgumentsHost) {
    // 并发写入绕过了 Service 的唯一性预检时，由数据库唯一索引拒绝，这里转换成业务错误而不是 500
    if (isUniqueViolation(exception))
      exception = new BusinessException(ErrorEnum.DATA_ALREADY_EXISTS)
    // Service 用 findOneByOrFail 等 *OrFail 方法表达“必须存在”，统一在这里转换成“资源不存在”
    else if (exception instanceof EntityNotFoundError)
      exception = new BusinessException(ErrorEnum.REQUESTED_RESOURCE_NOT_FOUND)

    const ctx = host.switchToHttp()
    const request = ctx.getRequest<NodeRequest>()
    const response = ctx.getResponse<NodeResponse>()

    const status = this.getStatus(exception)
    let message = this.getErrorMessage(exception)

    // 业务异常的 HTTP 状态是 200，进不了这个分支。
    // 真正的 500 在生产环境换成统一文案，SQL 和堆栈只留在日志里。
    if (status === HttpStatus.INTERNAL_SERVER_ERROR && !(exception instanceof BusinessException)) {
      this.logger.error(exception)
      if (!isDev)
        message = ErrorEnum.SERVER_ERROR.split(':')[1]
    }
    else {
      this.logger.warn(`错误信息：(${status}) ${message} Path: ${safeDecodeURI(request.originalUrl)}`)
    }

    const resBody: IBaseResponse = {
      code: exception instanceof BusinessException
        ? exception.getErrorCode()
        : status,
      message,
      data: null,
    }

    response.status(status).json(resBody)
  }

  private getStatus(exception: unknown): number {
    if (exception instanceof HttpException)
      return exception.getStatus()
    if (exception instanceof QueryFailedError)
      return HttpStatus.INTERNAL_SERVER_ERROR

    const error = exception as ErrorLike | undefined
    return error?.status ?? error?.statusCode ?? HttpStatus.INTERNAL_SERVER_ERROR
  }

  private getErrorMessage(exception: unknown): string {
    if (exception instanceof HttpException || exception instanceof QueryFailedError)
      return exception.message

    const error = exception as (ErrorLike & { response?: { message?: string } }) | undefined
    return error?.response?.message ?? error?.message ?? String(exception)
  }
}

function safeDecodeURI(url: string) {
  try {
    return decodeURI(url)
  }
  catch {
    return url
  }
}
