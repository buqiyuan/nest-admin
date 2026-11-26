import { BadRequestException, Injectable, Logger } from '@nestjs/common'

import { Mission } from '../mission.decorator'

export interface HttpRequestJobConfig {
  url: string
  method?: string
  headers?: Record<string, string>
  params?: Record<string, string | number | boolean>
  /** 对象会按 JSON 发送 */
  data?: unknown
  /** 毫秒 */
  timeout?: number
}

/**
 * 发起 HTTP 请求的任务，参数沿用旧版 axios 配置里的常用字段
 */
@Injectable()
@Mission()
export class HttpRequestJob {
  private readonly logger = new Logger(HttpRequestJob.name)

  async handle(config: HttpRequestJobConfig): Promise<void> {
    if (!config?.url)
      throw new BadRequestException('Http request job param is empty')

    const url = new URL(config.url)
    for (const [key, value] of Object.entries(config.params ?? {}))
      url.searchParams.set(key, String(value))

    const headers = new Headers(config.headers)
    let body: string | undefined
    if (config.data != null) {
      body = typeof config.data === 'string'
        ? config.data
        : JSON.stringify(config.data)
      if (typeof config.data !== 'string' && !headers.has('content-type'))
        headers.set('content-type', 'application/json')
    }

    const response = await fetch(url, {
      method: config.method?.toUpperCase() ?? 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(config.timeout ?? 30_000),
    })
    // 非 2xx 视为任务失败，由任务日志记录
    if (!response.ok)
      throw new Error(`${response.status} ${response.statusText}`)

    this.logger.log(`${url.origin}${url.pathname} -> ${response.status}`)
  }
}
