import { Global, Module } from '@nestjs/common'

import { OnlineModule } from '../system/online/online.module'

import { SseController } from './sse.controller'
import { SseService } from './sse.service'

// 全局单例：菜单、角色等模块直接注入 SseService，无需导入本模块（避免与 Auth 相关模块循环依赖）
@Global()
@Module({
  imports: [OnlineModule],
  controllers: [SseController],
  providers: [SseService],
  exports: [SseService],
})
export class SseModule {}
