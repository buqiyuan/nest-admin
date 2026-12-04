import type { ValidationError } from '@nestjs/common'
import type { NestNodeApplication } from '@nestjs/platform-node'
import type { ConfigKeyPaths } from './config'

import path from 'node:path'
import {
  Logger,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { useContainer } from 'class-validator'
import { Logger as PinoLogger } from 'nestjs-pino'

import { AppModule } from './app.module'
import { createNodeAdapter } from './common/adapters/node.adapter'
import { RedisIoAdapter } from './common/adapters/socket.adapter'
import { setupSwagger } from './setup-swagger'

/** 取第一条校验失败信息，嵌套 DTO 的错误挂在 children 上 */
function firstConstraintMessage(errors: ValidationError[]): string | undefined {
  for (const error of errors) {
    const message = error.constraints && Object.values(error.constraints)[0]
    if (message)
      return message
    const nested = firstConstraintMessage(error.children ?? [])
    if (nested)
      return nested
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(AppModule, createNodeAdapter(), {
    bufferLogs: true,
    // 由下方 useBodyParser 统一配置请求体大小
    bodyParser: false,
  })
  app.useLogger(app.get(PinoLogger))

  const configService = app.get(ConfigService<ConfigKeyPaths>)
  const { port, globalPrefix, corsOrigins } = configService.get('app', { infer: true })

  app.useBodyParser('json', { limit: '1mb' })
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true })

  app.useSecurityHeaders({
    // 上传的图片、头像需要被前端（不同源）直接引用
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // 允许通过 http 访问（内网部署、本地调试），由反向代理负责 https 跳转
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: null },
    },
    strictTransportSecurity: false,
  })

  // `*` 与 credentials 不能同时使用；接口通过 Authorization 头鉴权，任意来源时不需要携带 Cookie
  const anyOrigin = corsOrigins.includes('*')
  app.enableCors({
    origin: anyOrigin ? '*' : corsOrigins,
    credentials: !anyOrigin,
    methods: [
      'GET',
      'POST',
      'PUT',
      'DELETE',
      'PATCH',
      'OPTIONS',
    ],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'x-request-id',
      'x-uuid',
      'x-idempotence',
    ],
    exposedHeaders: ['x-request-id'],
  })

  // class-validator 的 DTO 类中注入 nest 容器的依赖 (用于自定义验证器)
  useContainer(app.select(AppModule), { fallbackOnErrors: true })

  app.setGlobalPrefix(globalPrefix)
  app.useStaticAssets(path.join(__dirname, '..', 'public'))
  // 收到 SIGTERM 时优雅关闭：停止接收请求、等待 BullMQ worker、断开数据库与 Redis
  app.enableShutdownHooks()

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      transformOptions: { enableImplicitConversion: true },
      stopAtFirstError: true,
      exceptionFactory: errors => new UnprocessableEntityException(firstConstraintMessage(errors) ?? 'Validation failed'),
    }),
  )

  app.useWebSocketAdapter(new RedisIoAdapter(app))

  const printSwaggerLog = setupSwagger(app, configService)

  await app.listen(port, '0.0.0.0')

  const logger = new Logger('NestApplication')
  logger.log(`Server running on ${await app.getUrl()}`)
  printSwaggerLog?.()
}

const processLogger = new Logger('Process')

process.on('unhandledRejection', (reason) => {
  processLogger.error(reason)
})

// 进程状态已不可信，记录后退出，由容器 / 进程管理器重启
process.on('uncaughtException', (error) => {
  processLogger.fatal(error)
  process.exit(1)
})

bootstrap().catch((error) => {
  processLogger.fatal(error)
  process.exit(1)
})
