import type { NodeRequest } from '@nestjs/platform-node'

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { DataSource, In } from 'typeorm'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'

import { PUBLIC_KEY, RESOURCE_KEY, Roles } from '../auth.constant'
import { ResourceObject } from '../decorators/resource.decorator'

/** 从路径参数、请求体或查询参数中取出本次操作的资源 id */
function getRequestItems(request: NodeRequest): number[] {
  const { params = {}, body = {}, query = {} } = request
  const id = params.id ?? body?.id ?? query.id
  if (id != null) {
    return [
      Number(id),
    ]
  }

  return Array.isArray(body?.items)
    ? body.items.map(Number)
    : []
}

/**
 * 非管理员只能操作属于自己的数据
 */
@Injectable()
export class ResourceGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    const request = context.switchToHttp().getRequest<NodeRequest>()
    const isSse = request.headers.accept === 'text/event-stream'
    if (isPublic || isSse)
      return true

    const { user } = request
    if (!user)
      return false

    const resource = this.reflector.get<ResourceObject>(RESOURCE_KEY, context.getHandler())
    if (!resource?.entity || user.roles?.includes(Roles.ADMIN))
      return true

    const repo = this.dataSource.getRepository(resource.entity)
    const items = [
      ...new Set(getRequestItems(request)),
    ]
    if (items.length === 0 || items.some(id => !Number.isInteger(id)))
      throw new BusinessException(ErrorEnum.REQUESTED_RESOURCE_NOT_FOUND)

    if (resource.condition)
      return resource.condition(repo, items, user)

    // 每一条都必须属于当前用户，否则可以夹带他人数据的 id 越权操作
    const count = await repo.count({
      where: {
        id: In(items),
        user: { id: user.uid },
      },
    })
    if (count !== items.length)
      throw new BusinessException(ErrorEnum.REQUESTED_RESOURCE_NOT_FOUND)

    return true
  }
}
