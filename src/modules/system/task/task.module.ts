import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { LogModule } from '../log/log.module'

import { SYS_TASK_QUEUE_NAME } from './constant'
import { TaskController } from './task.controller'
import { TaskEntity } from './task.entity'
import { TaskConsumer } from './task.processor'
import { TaskService } from './task.service'

const providers = [TaskService, TaskConsumer]

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: SYS_TASK_QUEUE_NAME }),
    LogModule,
  ],
  controllers: [TaskController],
  providers,
  exports: [TypeOrmModule, ...providers],
})
export class TaskModule {}
