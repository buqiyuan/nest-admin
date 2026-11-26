import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'

import { TaskLogService } from '../log/services/task-log.service'

import { SYS_TASK_QUEUE_NAME } from './constant'
import { TaskService } from './task.service'
import { TaskJobPayload } from './task.util'

@Processor(SYS_TASK_QUEUE_NAME, {
  // 默认 30s 的锁会把稍慢的任务判定为 stalled 并重复执行
  lockDuration: 120_000,
  stalledInterval: 120_000,
  maxStalledCount: 3,
})
export class TaskConsumer extends WorkerHost {
  private logger = new Logger(TaskConsumer.name)

  constructor(
    private taskService: TaskService,
    private taskLogService: TaskLogService,
  ) {
    super()
  }

  async process(job: Job<TaskJobPayload>): Promise<void> {
    const { data } = job
    if (!data?.service || data.id == null) {
      this.logger.warn(`跳过 job ${job.id}：数据不是任务描述`)
      return
    }

    const startTime = Date.now()
    try {
      await this.taskService.callService(data.service, data.args)
      await this.taskLogService.create(data.id, 1, Date.now() - startTime)
    }
    catch (e) {
      // 任务自身的失败只记录到任务日志，不让 BullMQ 重试，避免有副作用的任务被重复执行
      await this.taskLogService.create(data.id, 0, Date.now() - startTime, `${e}`)
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<TaskJobPayload>) {
    this.taskService.updateTaskCompleteStatus(job).catch((error) => {
      this.logger.error(`updateTaskCompleteStatus failed: ${error}`)
    })
  }
}
