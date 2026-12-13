import { ObjectLiteral } from 'typeorm'

import { IPaginationMeta } from './interface'

export class Pagination<
  PaginationObject,
  T extends ObjectLiteral = IPaginationMeta,
> {
  constructor(
    public readonly items: PaginationObject[],

    public readonly meta: T,
  ) {}

  /** 转换当前页的数据（例如实体转响应模型），分页信息保持不变 */
  map<Next>(mapper: (item: PaginationObject) => Next): Pagination<Next, T> {
    return new Pagination(this.items.map(item => mapper(item)), this.meta)
  }
}
