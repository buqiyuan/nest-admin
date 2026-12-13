import type { TransportTargetOptions } from 'pino'
import { randomUUID } from 'node:crypto'

import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino'

import { ConfigKeyPaths, IAppConfig } from '~/config'
import { isDev } from '~/global/env'

/** SSE 通过 ?token= 传访问令牌，写日志前脱敏 */
function redactUrl(url = '') {
  return url.replace(/([?&]token=)[^&]*/gi, '$1[REDACTED]')
}

function rollingFile(file: string, level: string, maxFiles: number): TransportTargetOptions {
  return {
    target: 'pino-roll',
    level,
    options: {
      file,
      frequency: 'daily',
      dateFormat: 'yyyy-MM-dd',
      extension: '.log',
      mkdir: true,
      limit: { count: maxFiles },
    },
  }
}

@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => {
        const { level, maxFiles } = configService.get<IAppConfig>('app').logger

        const targets: TransportTargetOptions[] = [
          isDev
            ? {
                target: 'pino-pretty',
                level,
                options: { singleLine: true, translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l', ignore: 'pid,hostname' },
              }
            : {
                target: 'pino/file',
                level,
                options: { destination: 1 },
              },
        ]
        // 容器部署建议只输出到标准输出，由日志平台采集；传统部署可开启按天滚动的文件日志
        if (maxFiles > 0)
          targets.push(rollingFile('logs/app', level, maxFiles), rollingFile('logs/app-error', 'error', maxFiles))

        return {
          pinoHttp: {
            level,
            transport: { targets },
            genReqId: (req, res) => {
              const id = (req.headers['x-request-id'] as string) || randomUUID()
              res.setHeader('x-request-id', id)
              return id
            },
            customLogLevel: (_req, res, err) => {
              if (err || res.statusCode >= 500)
                return 'error'
              return res.statusCode >= 400
                ? 'warn'
                : 'info'
            },
            serializers: {
              req: req => ({
                id: req.id,
                method: req.method,
                url: redactUrl(req.url),
              }),
              res: res => ({ statusCode: res.statusCode }),
            },
            autoLogging: {
              // SSE 长连接与健康检查不记录访问日志
              ignore: req => req.headers.accept === 'text/event-stream' || /\/health(?:\/|$)/.test(req.url ?? ''),
            },
          },
        }
      },
    }),
  ],
})
export class LoggerModule {}
