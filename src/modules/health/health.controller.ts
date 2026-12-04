import { Controller, Get } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  DiskHealthIndicator,
  FetchHealthIndicator,
  HealthCheck,
  HealthCheckService,
  MemoryHealthIndicator,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus'
import { SkipThrottle } from '@nestjs/throttler'

import { definePermission, Perm } from '../auth/decorators/permission.decorator'
import { Public } from '../auth/decorators/public.decorator'

import { RedisHealthIndicator } from './redis.health'

export const PermissionHealth = definePermission('app:health', {
  NETWORK: 'network',
  DB: 'database',
  MH: 'memory-heap',
  MR: 'memory-rss',
  DISK: 'disk',
} as const)

@ApiTags('Health - 健康检查')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private http: FetchHealthIndicator,
    private db: TypeOrmHealthIndicator,
    private redis: RedisHealthIndicator,
    private memory: MemoryHealthIndicator,
    private disk: DiskHealthIndicator,
  ) {}

  @Get('live')
  @ApiOperation({ summary: '存活探针：进程能响应即视为存活' })
  @Public()
  @HealthCheck()
  live() {
    return this.health.check([])
  }

  @Get('ready')
  @ApiOperation({ summary: '就绪探针：数据库与 Redis 可用才接收流量' })
  @Public()
  @HealthCheck()
  ready() {
    return this.health.check([
      () => this.db.pingCheck('database'),
      () => this.redis.pingCheck('redis'),
    ])
  }

  @Get('network')
  @HealthCheck()
  @Perm(PermissionHealth.NETWORK)
  checkNetwork() {
    return this.health.check([
      () => this.http.pingCheck('buqiyuan', 'https://vue3-antdv-admin.pages.dev').withTimeout(3000),
    ])
  }

  @Get('database')
  @HealthCheck()
  @Perm(PermissionHealth.DB)
  checkDatabase() {
    return this.health.check([
      () => this.db.pingCheck('database'),
    ])
  }

  @Get('memory-heap')
  @HealthCheck()
  @Perm(PermissionHealth.MH)
  checkMemoryHeap() {
    // 堆内存不超过 200MB
    return this.health.check([
      () => this.memory.checkHeap('memory-heap', 200 * 1024 * 1024),
    ])
  }

  @Get('memory-rss')
  @HealthCheck()
  @Perm(PermissionHealth.MR)
  checkMemoryRSS() {
    // 常驻内存不超过 200MB
    return this.health.check([
      () => this.memory.checkRSS('memory-rss', 200 * 1024 * 1024),
    ])
  }

  @Get('disk')
  @HealthCheck()
  @Perm(PermissionHealth.DISK)
  checkDisk() {
    // 磁盘使用率不超过 75%
    return this.health.check([
      () => this.disk.checkStorage('disk', { thresholdPercent: 0.75, path: '/' }),
    ])
  }
}
