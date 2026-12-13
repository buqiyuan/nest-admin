import { ApiProperty } from '@nestjs/swagger'

import { BaseInfo, NamedRef, toBaseInfo, toNamedRef } from '~/common/model/entity.model'

import { CaptchaLogEntity } from '../entities/captcha-log.entity'
import { TaskLogEntity } from '../entities/task-log.entity'

export class LoginLogInfo {
  @ApiProperty({ description: '日志编号' })
  id: number

  @ApiProperty({ description: '登录ip', example: '1.1.1.1' })
  ip: string

  @ApiProperty({ description: '登录地址' })
  address: string

  @ApiProperty({ description: '系统', example: 'Windows 10' })
  os: string

  @ApiProperty({ description: '浏览器', example: 'Chrome' })
  browser: string

  @ApiProperty({ description: '登录用户名', example: 'admin' })
  username: string

  @ApiProperty({ description: '登录时间', example: '2023-12-22 16:46:20.333843' })
  time: string
}

export class TaskLogInfo extends BaseInfo {
  @ApiProperty({ description: '执行状态：0 失败，1 成功' })
  status: number

  @ApiProperty({ description: '执行信息', nullable: true, type: String })
  detail: string | null

  @ApiProperty({ description: '耗时（毫秒）' })
  consumeTime: number

  @ApiProperty({ description: '所属任务；任务被删除后为 null', nullable: true, type: NamedRef })
  task: NamedRef | null

  static from(entity: TaskLogEntity): TaskLogInfo {
    return {
      ...toBaseInfo(entity),
      status: entity.status,
      detail: entity.detail ?? null,
      consumeTime: entity.consumeTime,
      task: entity.task
        ? toNamedRef(entity.task)
        : null,
    }
  }
}

export class CaptchaLogInfo extends BaseInfo {
  @ApiProperty({ description: '用户编号' })
  userId: number

  @ApiProperty({ description: '账号' })
  account: string

  @ApiProperty({ description: '验证码' })
  code: string

  @ApiProperty({
    description: '验证码提供方',
    enum: ['sms', 'email'],
  })
  provider: 'sms' | 'email'

  static from(entity: CaptchaLogEntity): CaptchaLogInfo {
    return {
      ...toBaseInfo(entity),
      userId: entity.userId,
      account: entity.account,
      code: entity.code,
      provider: entity.provider,
    }
  }
}
