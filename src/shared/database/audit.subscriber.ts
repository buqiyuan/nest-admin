import { Injectable } from '@nestjs/common'
import { ClsService } from 'nestjs-cls'
import {
  DataSource,
  EntityMetadata,
  EntitySubscriberInterface,
  InsertEvent,
  ObjectLiteral,
  UpdateEvent,
} from 'typeorm'

import { RequestContext } from '~/common/context/request-context'

/**
 * 为继承 CompleteEntity 的实体自动写入 create_by / update_by。
 * save()、insert()、update() 以及 QueryBuilder 写入都会经过这里，业务代码无需再手动传操作人。
 */
@Injectable()
export class AuditSubscriber implements EntitySubscriberInterface {
  constructor(
    dataSource: DataSource,
    private readonly cls: ClsService<RequestContext>,
  ) {
    dataSource.subscribers.push(this)
  }

  beforeInsert(event: InsertEvent<ObjectLiteral>) {
    const userId = this.currentUserId()
    if (!userId || !event.entity)
      return
    // 新建时“最后修改人”就是创建人；调用方显式传入时不覆盖
    this.fill(event.metadata, event.entity, 'createBy', userId)
    this.fill(event.metadata, event.entity, 'updateBy', userId)
  }

  beforeUpdate(event: UpdateEvent<ObjectLiteral>) {
    const userId = this.currentUserId()
    if (!userId || !event.entity)
      return
    this.fill(event.metadata, event.entity, 'updateBy', userId, true)
  }

  private currentUserId() {
    // 定时任务、队列消费、迁移等场景没有请求上下文
    return this.cls.isActive()
      ? this.cls.get('userId')
      : undefined
  }

  private fill(metadata: EntityMetadata, entity: ObjectLiteral, property: 'createBy' | 'updateBy', userId: number, overwrite = false) {
    if (!metadata.findColumnWithPropertyName(property))
      return
    if (overwrite || entity[property] == null)
      entity[property] = userId
  }
}
