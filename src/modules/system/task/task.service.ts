import type { Job, JobSchedulerJobOptions } from 'bullmq'

import { InjectQueue } from '@nestjs/bullmq'
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common'
import { ModuleRef, Reflector } from '@nestjs/core'
import { UnknownElementException } from '@nestjs/core/errors/exceptions/unknown-element.exception'
import { InjectRepository } from '@nestjs/typeorm'
import { Queue } from 'bullmq'
import { Repository } from 'typeorm'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import { paginate } from '~/helper/paginate'
import { Pagination } from '~/helper/paginate/pagination'
import { TaskEntity } from '~/modules/system/task/task.entity'
import { MISSION_DECORATOR_KEY } from '~/modules/tasks/mission.decorator'
import { assertUnique, containing } from '~/shared/database/query.util'

import { SYS_TASK_QUEUE_NAME, TaskStatus } from './constant'
import { TaskDto, TaskQueryDto, TaskUpdateDto } from './task.dto'
import {
  buildJobPayload,
  buildSchedulerId,
  buildTaskSchedule,
  shouldRetireRepeatableTask,
  SYS_TASK_JOB_NAME,
  TASK_JOB_KEEP,
  TaskJobPayload,
} from './task.util'

@Injectable()
export class TaskService implements OnApplicationBootstrap {
  private logger = new Logger(TaskService.name)

  constructor(
    @InjectRepository(TaskEntity)
    private taskRepository: Repository<TaskEntity>,
    @InjectQueue(SYS_TASK_QUEUE_NAME) private taskQueue: Queue<TaskJobPayload>,
    private moduleRef: ModuleRef,
    private reflector: Reflector,
  ) {}

  async onApplicationBootstrap() {
    await this.syncSchedulers()
  }

  /**
   * 以数据库为准对齐 Redis 中的调度器。upsertJobScheduler 是幂等的，
   * 多个实例同时启动也只会保留一份调度，因此不需要分布式锁。
   */
  async syncSchedulers(): Promise<void> {
    const tasks = await this.taskRepository.findBy({ status: TaskStatus.Activited })
    const expected = new Set<string>()
    for (const task of tasks) {
      try {
        await this.upsertScheduler(task)
        expected.add(buildSchedulerId(task.id))
      }
      catch (error) {
        this.logger.error(`恢复任务 ${task.id} 失败：${error}`)
      }
    }

    const schedulers = await this.taskQueue.getJobSchedulers()
    for (const scheduler of schedulers) {
      if (!expected.has(scheduler.key))
        await this.taskQueue.removeJobScheduler(scheduler.key)
    }
  }

  async list({
    page,
    pageSize,
    name,
    service,
    type,
    status,
  }: TaskQueryDto): Promise<Pagination<TaskEntity>> {
    const queryBuilder = this.taskRepository
      .createQueryBuilder('task')
      .where({
        ...(name
          ? {
              name: containing(name),
            }
          : null),
        ...(service
          ? {
              service: containing(service),
            }
          : null),
        ...(type != null
          ? { type }
          : null),
        ...(status != null
          ? { status }
          : null),
      })
      .orderBy('task.id', 'ASC')

    return paginate(queryBuilder, { page, pageSize })
  }

  async info(id: number): Promise<TaskEntity> {
    const task = await this.taskRepository.findOneBy({ id })
    if (!task)
      throw new NotFoundException('Task Not Found')

    return task
  }

  async delete(task: TaskEntity): Promise<void> {
    await this.stop(task)
    await this.taskRepository.delete(task.id)
  }

  /** 手动执行一次 */
  async once(task: TaskEntity): Promise<void> {
    await this.taskQueue.add(SYS_TASK_JOB_NAME, buildJobPayload(task), {
      removeOnComplete: TASK_JOB_KEEP,
      removeOnFail: TASK_JOB_KEEP,
    })
  }

  async create(dto: TaskDto): Promise<void> {
    await assertUnique(this.taskRepository, { name: dto.name }, '任务名称已存在')
    const result = await this.taskRepository.save(dto)
    await this.applyStatus(await this.info(result.id))
  }

  async update(id: number, dto: TaskUpdateDto): Promise<void> {
    await assertUnique(this.taskRepository, { name: dto.name }, '任务名称已存在', id)
    await this.taskRepository.update(id, dto)
    await this.applyStatus(await this.info(id))
  }

  private async applyStatus(task: TaskEntity) {
    if (task.status === TaskStatus.Activited)
      await this.start(task)
    else
      await this.stop(task)
  }

  async start(task: TaskEntity): Promise<void> {
    let jobOpts: string
    try {
      jobOpts = await this.upsertScheduler(task)
    }
    catch (error) {
      await this.stop(task)
      throw new BadRequestException(error instanceof Error
        ? error.message
        : 'Task Start failed')
    }

    await this.taskRepository.update(task.id, { jobOpts, status: TaskStatus.Activited })
  }

  async stop(task: TaskEntity): Promise<void> {
    // 同时会删除调度器已生成、尚未执行的下一拍
    await this.taskQueue.removeJobScheduler(buildSchedulerId(task.id))
    await this.taskRepository.update(task.id, { status: TaskStatus.Disabled })
  }

  /** 返回写入数据库的调度配置，便于在管理界面查看 */
  private async upsertScheduler(task: TaskEntity): Promise<string> {
    const { schedulerId, repeat, template } = buildTaskSchedule(task)
    await this.taskQueue.upsertJobScheduler(schedulerId, repeat, template)
    return JSON.stringify({ schedulerId, repeat })
  }

  /** 次数用尽或超过结束时间后，停掉调度并把任务标记为禁用 */
  async updateTaskCompleteStatus(job: Job<TaskJobPayload>): Promise<void> {
    const tid = job.data?.id
    if (!tid || !job.repeatJobKey)
      return

    const task = await this.taskRepository.findOneBy({ id: tid })
    if (!task || task.status !== TaskStatus.Activited)
      return

    // 调度器产生的 job 在 opts.repeat.count 中记录当前是第几次执行
    const count = (job.opts as JobSchedulerJobOptions).repeat?.count
    if (!shouldRetireRepeatableTask(task, { count }))
      return

    this.logger.log(`任务 ${tid} 已完成全部调度（count=${count ?? 'n/a'}），自动停用`)
    await this.stop(task)
  }

  /** 只允许执行标记了 @Mission() 的服务方法，防止通过任务调用任意 Provider */
  async checkHasMissionMeta(
    nameOrInstance: string | object,
    exec: string,
  ): Promise<void> {
    try {
      const service = typeof nameOrInstance === 'string'
        ? await this.moduleRef.get(nameOrInstance, { strict: false })
        : nameOrInstance

      if (!service || !exec || typeof service[exec] !== 'function')
        throw new NotFoundException('任务不存在')

      const hasMission = this.reflector.get<boolean>(MISSION_DECORATOR_KEY, service.constructor)
      if (!hasMission)
        throw new BusinessException(ErrorEnum.INSECURE_MISSION)
    }
    catch (e) {
      if (e instanceof UnknownElementException)
        throw new NotFoundException('任务不存在')
      throw e
    }
  }

  /** 根据 `服务名.方法名` 调用任务，例如 LogClearJob.clearLoginLog */
  async callService(name: string, args: string | null): Promise<void> {
    const [serviceName, methodName] = name.split('.')
    if (!methodName)
      throw new BadRequestException('serviceName define BadRequestException')

    const service = await this.moduleRef.get(serviceName, { strict: false })
    await this.checkHasMissionMeta(service, methodName)

    if (!args) {
      await service[methodName]()
      return
    }

    const parsedArgs = this.safeParse(args)
    // 数组形式的参数会展开成方法的多个参数
    if (Array.isArray(parsedArgs))
      await service[methodName](...parsedArgs)
    else
      await service[methodName](parsedArgs)
  }

  /**
   * 任务参数。能解析成 JSON 就按 JSON 传，否则把原文字符串交给方法。
   * 解析失败不能抛错，不然一段普通文本会让任务直接失败。
   */
  safeParse(args: string): unknown {
    try {
      return JSON.parse(args)
    }
    catch {
      return args
    }
  }
}
