export enum TaskStatus {
  Disabled = 0,
  Activited = 1,
}

export enum TaskType {
  Cron = 0,
  Interval = 1,
}

/** BullMQ 队列名不能包含 `:` */
export const SYS_TASK_QUEUE_NAME = 'sys-task'
