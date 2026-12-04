import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { Observable } from 'rxjs'
import { map } from 'rxjs/operators'

import { ResOp } from '~/common/model/response.model'

import { BYPASS_KEY } from '../decorators/bypass.decorator'

/**
 * 统一包装接口响应结果，不需要包装时添加 @Bypass 装饰器。
 * 嵌套查询参数（?a[]=1&a[]=2）已由 NodeAdapter 的 querystringParser 解析。
 */
@Injectable()
export class TransformInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<any>): Observable<any> {
    const bypass = this.reflector.get<boolean>(BYPASS_KEY, context.getHandler())
    if (bypass)
      return next.handle()

    return next.handle().pipe(map(data => new ResOp(HttpStatus.OK, data ?? null)))
  }
}
