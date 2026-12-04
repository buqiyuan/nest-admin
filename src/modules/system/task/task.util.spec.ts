import { Packr } from 'msgpackr'
import { describe, expect, it } from 'vitest'

import { TaskType } from './constant'
import {
  buildSchedulerId,
  buildTaskSchedule,
  shouldRetireRepeatableTask,
  SYS_TASK_JOB_NAME,
  TASK_JOB_KEEP,
} from './task.util'

// 与 BullMQ 序列化 job 数据时的配置一致
const packer = new Packr({
  useRecords: false,
  encodeUndefinedAsNil: true,
})

describe('buildTaskSchedule', () => {
  const cronTask = {
    id: 4,
    type: TaskType.Cron,
    service: 'HttpRequestJob.handle',
    data: '{"url":"https://example.com","method":"GET"}',
    cron: '*/2 * * * * *',
    every: 0,
    limit: 0,
    startTime: new Date('2026-01-01T00:00:00.000Z'),
    endTime: null,
  }

  it('uses a stable job name and keeps the payload as data', () => {
    const { template } = buildTaskSchedule(cronTask)

    expect(template.name).toBe(SYS_TASK_JOB_NAME)
    expect(template.data).toEqual({
      id: 4,
      service: 'HttpRequestJob.handle',
      args: cronTask.data,
    })
  })

  it('uses a non-numeric scheduler id without colons', () => {
    const { schedulerId } = buildTaskSchedule(cronTask)

    expect(schedulerId).toBe('task-4')
    expect(/^\d+$/.test(schedulerId)).toBe(false)
    expect(schedulerId.includes(':')).toBe(false)
    expect(() => buildSchedulerId(0)).toThrow()
  })

  it('keeps a bounded number of finished jobs', () => {
    const { template } = buildTaskSchedule(cronTask)

    expect(template.opts).toEqual({ removeOnComplete: TASK_JOB_KEEP, removeOnFail: TASK_JOB_KEEP })
  })

  it('maps cron to pattern and drops a non-positive limit', () => {
    const { repeat, template } = buildTaskSchedule(cronTask)

    expect(repeat).toEqual({
      pattern: '*/2 * * * * *',
      startDate: Date.parse('2026-01-01T00:00:00.000Z'),
    })
    expect(() => packer.pack(template.data)).not.toThrow()
  })

  it('maps interval tasks to every and packs unicode payloads', () => {
    const { repeat, template } = buildTaskSchedule({
      id: 9,
      type: TaskType.Interval,
      service: '邮件任务.发送',
      data: '你好，调度',
      every: 1000,
      limit: 3,
    })

    expect(repeat).toEqual({ every: 1000, limit: 3 })
    expect(packer.unpack(packer.pack(template.data))).toEqual(template.data)
  })

  it('rejects invalid schedules', () => {
    expect(() => buildTaskSchedule({
      id: 1,
      type: TaskType.Interval,
      service: 'a.b',
      every: 50,
    })).toThrow(/every/)
    expect(() => buildTaskSchedule({
      id: 1,
      type: TaskType.Cron,
      service: 'a.b',
      cron: ' ',
    })).toThrow(/cron/)
    expect(() => buildTaskSchedule({
      id: 1,
      type: TaskType.Cron,
      service: 'a.b',
      cron: '* * * * *',
      startTime: '2026-02-01',
      endTime: '2026-01-01',
    })).toThrow(/endTime/)
  })
})

describe('shouldRetireRepeatableTask', () => {
  const now = Date.parse('2026-06-01T00:00:00.000Z')

  it('does not stop a healthy repeat just because the previous tick is already due', () => {
    expect(shouldRetireRepeatableTask({ limit: 0, endTime: null }, { count: 8, now })).toBe(false)
    expect(shouldRetireRepeatableTask({ limit: -1, endTime: null }, { count: 1, now })).toBe(false)
  })

  it('stops when the configured limit has been consumed', () => {
    expect(shouldRetireRepeatableTask({ limit: 3, endTime: null }, { count: 3, now })).toBe(true)
    expect(shouldRetireRepeatableTask({ limit: 3, endTime: null }, { count: 2, now })).toBe(false)
  })

  it('stops once endTime has passed', () => {
    expect(shouldRetireRepeatableTask({
      limit: 0,
      endTime: new Date(now - 1),
    }, { count: 1, now })).toBe(true)
    expect(shouldRetireRepeatableTask({
      limit: 0,
      endTime: new Date(now + 60_000),
    }, { count: 4, now })).toBe(false)
  })
})
