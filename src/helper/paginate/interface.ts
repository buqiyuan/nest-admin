import { ObjectLiteral } from 'typeorm'

export enum PaginationTypeEnum {
  /**
   * 直接变成 SQL 的 LIMIT / OFFSET，限制的是行。
   * 手写 join 之后走 getRawMany 时用这个。take/skip 会套一层去重子查询，这种 join 套不进去。
   */
  LIMIT_AND_OFFSET = 'limit',
  /**
   * QueryBuilder 的 take / skip。有映射关系时按实体去重后再分页，总数不受这一页影响。
   * 普通列表用它。
   */
  TAKE_AND_SKIP = 'take',
}

export interface IPaginationOptions {
  /** 缺省为第 1 页 */
  page?: number
  /** 缺省为每页 10 条 */
  pageSize?: number
  paginationType?: PaginationTypeEnum
}

export interface IPaginationMeta extends ObjectLiteral {
  itemCount: number
  totalItems?: number
  itemsPerPage: number
  totalPages?: number
  currentPage: number
}

export interface IPaginationLinks {
  first?: string
  previous?: string
  next?: string
  last?: string
}
