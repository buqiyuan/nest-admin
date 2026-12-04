import type { ExecutionContext } from '@nestjs/common'
import type { NodeRequest } from '@nestjs/platform-node'
import { createParamDecorator } from '@nestjs/common'

import { getIp } from '~/utils/ip.util'

/**
 * 快速获取IP
 */
export const Ip = createParamDecorator((_, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<NodeRequest>()
  return getIp(request)
})

/**
 * 获取当前命中的路由模板（如 /api/users/:id），不包含实际参数值
 */
export const Uri = createParamDecorator((_, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<NodeRequest>()
  return request.route?.path
})
