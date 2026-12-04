import type { RepeatOptions } from 'bullmq'

import { TaskType } from './constant'

export const SYS_TASK_JOB_NAME = 'sys-task'

/** 保留最近若干条完成/失败记录，便于在 Redis 中排查；`true` 会立即删除，`false` 会无限堆积 */
export const TASK_JOB_KEEP = 100

export interface TaskScheduleSource {
  id: number
  type: number
  every?: number | null
  cron?: string | null
  startTime?: Date | string | null
  endTime?: Date | string | null
  limit?: number | null
  service: string
  data?: string | null
}

export interface TaskJobPayload {
  id: number
  service: string
  args: string | null
}

export type TaskRepeatOptions = Pick<RepeatOptions, 'pattern' | 'every' | 'startDate' | 'endDate' | 'limit'>

export interface TaskSchedule {
  schedulerId: string
  repeat: TaskRepeatOptions
  template: {
    name: string
    data: TaskJobPayload
    opts: { removeOnComplete: number, removeOnFail: number }
  }
}

/** BullMQ 的自定义 id 不能是纯数字（会与自增 id 冲突），也不能包含 `:` */
export function buildSchedulerId(taskId: number): string {
  if (!Number.isInteger(taskId) || taskId <= 0)
    throw new TypeError(`invalid task id: ${taskId}`)

  return `task-${taskId}`
}

export function toEpoch(value: Date | string | null | undefined): number | undefined {
  if (value == null || value === '')
    return undefined

  const date = value instanceof Date
    ? value
    : new Date(value)
  const ms = date.getTime()
  if (Number.isNaN(ms))
    throw new TypeError(`invalid date: ${String(value)}`)

  return ms
}

export function buildRepeatOptions(task: TaskScheduleSource): TaskRepeatOptions {
  const repeat: TaskRepeatOptions = {}

  if (task.type === TaskType.Interval) {
    const every = Number(task.every)
    if (!Number.isInteger(every) || every < 100)
      throw new TypeError('interval every must be an integer >= 100')

    repeat.every = every
  }
  else {
    const cron = (task.cron ?? '').trim()
    if (!cron)
      throw new TypeError('cron expression is empty')

    repeat.pattern = cron
  }

  const startDate = toEpoch(task.startTime)
  const endDate = toEpoch(task.endTime)
  if (startDate != null && endDate != null && endDate < startDate)
    throw new TypeError('endTime is before startTime')

  if (startDate != null)
    repeat.startDate = startDate
  if (endDate != null)
    repeat.endDate = endDate

  // limit 为 0 或负数表示不限制次数，不能原样传给 BullMQ，否则第一次就达到上限
  if (task.limit != null && task.limit > 0)
    repeat.limit = task.limit

  return repeat
}

export function buildJobPayload(task: Pick<TaskScheduleSource, 'id' | 'service' | 'data'>): TaskJobPayload {
  return {
    id: Number(task.id),
    service: task.service,
    args: task.data ?? null,
  }
}

export function buildTaskSchedule(task: TaskScheduleSource): TaskSchedule {
  return {
    schedulerId: buildSchedulerId(task.id),
    repeat: buildRepeatOptions(task),
    template: {
      name: SYS_TASK_JOB_NAME,
      data: buildJobPayload(task),
      opts: { removeOnComplete: TASK_JOB_KEEP, removeOnFail: TASK_JOB_KEEP },
    },
  }
}

/**
 * 只在执行次数用尽或结束时间已到时停用任务。
 * 不能用 `next < now` 判断：间隔任务只要某一轮比 every 慢，下一拍的时间就已经落在过去。
 */
export function shouldRetireRepeatableTask(
  task: { limit?: number | null, endTime?: Date | string | null },
  run: { count?: number | null, now?: number },
): boolean {
  const now = run.now ?? Date.now()
  if (task.limit != null && task.limit > 0 && (run.count ?? 0) >= task.limit)
    return true

  const end = toEpoch(task.endTime)
  if (end != null && now >= end)
    return true

  return false
}
