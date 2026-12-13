import type { NodeRequest } from '@nestjs/platform-node'

import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common'

/**
 * 获取 JwtAuthGuard 挂载到 request 上的访问令牌。
 * 只能用在需要登录的接口上；@Public() 接口未携带令牌时会直接返回 401。
 */
export const AccessToken = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const { accessToken } = ctx.switchToHttp().getRequest<NodeRequest>()
    if (!accessToken)
      throw new UnauthorizedException()
    return accessToken
  },
)
