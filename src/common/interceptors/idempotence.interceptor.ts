import type { NodeRequest } from '@nestjs/platform-node'
import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import Redis from 'ioredis'
import { catchError, from, mergeMap } from 'rxjs'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'
import { hashString } from '~/utils'
import { getIp } from '~/utils/ip.util'
import { getRedisKey } from '~/utils/redis.util'

import { HTTP_IDEMPOTENCE_OPTIONS } from '../decorators/idempotence.decorator'

const IdempotenceHeaderKey = 'x-idempotence'

/** Redis 中记录的处理状态 */
const PENDING = '0'
const DONE = '1'

export interface IdempotenceOption {
  errorMessage?: string
  pendingMessage?: string

  /**
   * 如果重复请求的话，手动处理异常
   */
  handler?: (req: NodeRequest) => any

  /**
   * 记录重复请求的时间（秒）
   * @default 60
   */
  expired?: number

  /**
   * 如果 header 没有幂等 key，根据 request 生成 key，如何生成这个 key 的方法
   */
  generateKey?: (req: NodeRequest) => string

  /**
   * 仅读取 header 的 key，不自动生成
   * @default false
   */
  disableGenerateKey?: boolean
}

@Injectable()
export class IdempotenceInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<NodeRequest>()
    const options = this.reflector.get<IdempotenceOption | undefined>(HTTP_IDEMPOTENCE_OPTIONS, context.getHandler())

    if (!options || request.method === 'GET')
      return next.handle()

    const {
      errorMessage = '相同请求成功后在 60 秒内只能发送一次',
      pendingMessage = '相同请求正在处理中...',
      handler: errorHandler,
      expired = 60,
      disableGenerateKey = false,
    } = options

    const headerKey = request.headers[IdempotenceHeaderKey] as string | undefined
    const generatedKey = disableGenerateKey
      ? undefined
      : (options.generateKey ?? generateRequestKey)(request)
    const rawKey = headerKey || generatedKey
    if (!rawKey)
      return next.handle()

    const idempotenceKey = getRedisKey(`idempotence:${rawKey}`)

    // SET NX 原子占位，避免并发的两个相同请求同时通过检查
    const acquired = await this.redis.set(idempotenceKey, PENDING, 'EX', expired, 'NX')
    if (!acquired) {
      if (errorHandler)
        return from(Promise.resolve(errorHandler(request)))

      const state = await this.redis.get(idempotenceKey)
      throw new ConflictException(state === DONE
        ? errorMessage
        : pendingMessage)
    }

    return next.handle().pipe(
      mergeMap(async (data) => {
        await this.redis.set(idempotenceKey, DONE, 'KEEPTTL')
        return data
      }),
      catchError(async (err) => {
        await this.redis.del(idempotenceKey)
        throw err
      }),
    )
  }
}

/** 没有 x-idempotence 头时，用请求内容 + 客户端标识生成幂等 key */
function generateRequestKey(req: NodeRequest) {
  const { body, params, query, headers, url } = req
  const payload: Record<string, unknown> = { body, url, params, query }

  const uuid = headers['x-uuid']
  if (uuid) {
    payload.uuid = uuid
  }
  else {
    const ua = headers['user-agent']
    const ip = getIp(req)
    if (!ua && !ip) {
      // 来源都对不上时不生成 key。拦截器会跳过幂等，而不是把这些请求收成同一次。
      return undefined
    }
    Object.assign(payload, { ua, ip })
  }

  return hashString(JSON.stringify(payload))
}
