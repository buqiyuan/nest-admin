import {
  FindOperator,
  FindOptionsWhere,
  ILike,
  Not,
  ObjectLiteral,
  QueryFailedError,
  Repository,
} from 'typeorm'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'

/**
 * 大小写不敏感的“包含”匹配，MySQL 与 PostgreSQL 行为一致（PostgreSQL 的 LIKE 区分大小写）。
 * 用户输入里的 % 和 _ 会被转义，按字面量匹配。
 */
export function containing(value: string): FindOperator<string> {
  return ILike(`%${value.replace(/[\\%_]/g, '\\$&')}%`)
}

/**
 * 写入前的唯一性预检，用于给出指明字段的友好提示。
 * 并发写入时两个请求可能同时通过预检，最终由数据库唯一索引兜底，见 {@link isUniqueViolation}。
 * @param repository 目标实体的仓储
 * @param where 需要唯一的字段；值为空（部分更新未提交该字段）时跳过
 * @param message 冲突时返回给用户的提示
 * @param excludeId 编辑时传入当前记录 id，排除自身
 */
export async function assertUnique<E extends ObjectLiteral & { id: number }>(
  repository: Repository<E>,
  where: FindOptionsWhere<E>,
  message: string,
  excludeId?: number,
): Promise<void> {
  if (Object.values(where).some(value => value == null))
    return

  const exists = await repository.exists({
    where: excludeId == null
      ? where
      : {
          ...where,
          id: Not(excludeId),
        },
  })
  if (exists)
    throw new BusinessException(ErrorEnum.DATA_ALREADY_EXISTS, message)
}

/** 是否为唯一约束冲突（MySQL ER_DUP_ENTRY / PostgreSQL unique_violation） */
export function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError))
    return false
  const { code } = error.driverError as { code?: string }
  return code === 'ER_DUP_ENTRY' || code === '23505'
}
