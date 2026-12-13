import type { ClsStore } from 'nestjs-cls'

/**
 * 请求级上下文，由 ClsModule 在鉴权守卫之后写入。
 * 供持久层等拿不到 Request 对象的地方读取，避免为此把 Provider 声明成 REQUEST 作用域。
 */
export interface RequestContext extends ClsStore {
  /** 当前登录用户 id；匿名接口、定时任务和队列任务中为空 */
  userId?: number
}
