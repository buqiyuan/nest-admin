import type { NodeRequest } from '@nestjs/platform-node'

import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import { AuthService } from '~/modules/auth/auth.service'

import { ALLOW_ANON_KEY, PERMISSION_KEY, PUBLIC_KEY, Roles } from '../auth.constant'

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    if (isPublic)
      return true

    const { user } = context.switchToHttp().getRequest<NodeRequest>()
    if (!user)
      throw new BusinessException(ErrorEnum.INVALID_LOGIN)

    // allowAnon 是需要登录后可访问(无需权限), Public 则是无需登录也可访问.
    const allowAnon = this.reflector.get<boolean>(ALLOW_ANON_KEY, context.getHandler())
    if (allowAnon)
      return true

    const requiredPermission = this.reflector.getAllAndOverride<string | string[]>(
      PERMISSION_KEY,
      [
        context.getHandler(),
        context.getClass(),
      ],
    )

    // 控制器没有设置接口权限，则默认通过
    if (!requiredPermission)
      return true

    // 管理员放开所有权限。roles 由 JwtAuthGuard 从数据库读取，而不是令牌声明
    if (user.roles?.includes(Roles.ADMIN))
      return true

    const allPermissions = await this.authService.getPermissionsCache(user.uid)
      ?? await this.authService.refreshPermissionsCache(user.uid)

    // 传入数组时需要同时拥有全部权限
    const required = Array.isArray(requiredPermission)
      ? requiredPermission
      : [requiredPermission]
    if (!required.every(p => allPermissions.includes(p)))
      throw new BusinessException(ErrorEnum.NO_PERMISSION)

    return true
  }
}
