import { ApiProperty } from '@nestjs/swagger'

import { BaseInfo, toBaseInfo } from '~/common/model/entity.model'

import { TaskEntity } from './task.entity'

export class TaskInfo extends BaseInfo {
  @ApiProperty({ description: '任务名' })
  name: string

  @ApiProperty({ description: '任务标识' })
  service: string

  @ApiProperty({ description: '任务类型：0 cron，1 间隔' })
  type: number

  @ApiProperty({ description: '任务状态：0 禁用，1 启用' })
  status: number

  @ApiProperty({ description: '开始时间', nullable: true, type: Date })
  startTime: Date | null

  @ApiProperty({ description: '结束时间', nullable: true, type: Date })
  endTime: Date | null

  @ApiProperty({ description: '限制执行次数，0 或负数不限制' })
  limit: number

  @ApiProperty({ description: 'cron 表达式' })
  cron: string

  @ApiProperty({ description: '执行间隔，毫秒' })
  every: number

  @ApiProperty({ description: '任务参数' })
  data: string

  @ApiProperty({ description: '调度配置（只读，由调度器写入）' })
  jobOpts: string

  @ApiProperty({ description: '任务描述' })
  remark: string

  static from(entity: TaskEntity): TaskInfo {
    return {
      ...toBaseInfo(entity),
      name: entity.name,
      service: entity.service,
      type: entity.type,
      status: entity.status,
      startTime: entity.startTime ?? null,
      endTime: entity.endTime ?? null,
      limit: entity.limit,
      cron: entity.cron,
      every: entity.every,
      data: entity.data,
      jobOpts: entity.jobOpts,
      remark: entity.remark,
    }
  }
}
