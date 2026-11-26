import { applyDecorators, SetMetadata, UseInterceptors } from '@nestjs/common'

import { IdempotenceInterceptor, IdempotenceOption } from '../interceptors/idempotence.interceptor'

export const HTTP_IDEMPOTENCE_OPTIONS = Symbol('__idempotence_options__')

/**
 * 幂等：同一请求（x-idempotence 头或请求内容哈希）在有效期内只处理一次
 */
export function Idempotence(options: IdempotenceOption = {}) {
  return applyDecorators(
    SetMetadata(HTTP_IDEMPOTENCE_OPTIONS, options),
    UseInterceptors(IdempotenceInterceptor),
  )
}
