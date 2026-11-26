import type { NodeRequest } from '@nestjs/platform-node'

import { createParamDecorator, ExecutionContext } from '@nestjs/common'

type Payload = keyof IAuthUser

/**
 * 获取 JwtAuthGuard 挂载到 request 上的当前登录用户
 */
export const AuthUser = createParamDecorator(
  (data: Payload, ctx: ExecutionContext) => {
    const { user } = ctx.switchToHttp().getRequest<NodeRequest>()
    return data ? user?.[data] : user
  },
)
