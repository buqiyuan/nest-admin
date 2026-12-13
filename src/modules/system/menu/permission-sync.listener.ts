import { Injectable } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'

import { ROOT_ROLE_ID } from '~/constants/system.constant'
import { SseService } from '~/modules/sse/sse.service'

import { RoleChangedEvent, RoleEvents } from '../role/role.events'
import { RoleService } from '../role/role.service'

import { MenuChangedEvent, MenuEvents } from './menu.events'
import { MenuService } from './menu.service'

/**
 * 菜单、角色变更后，重算在线用户的权限缓存并通知前端重新拉取菜单。
 * 写库已经提交，这里失败只记日志（@OnEvent 默认 suppressErrors），不影响接口返回。
 */
@Injectable()
export class PermissionSyncListener {
  constructor(
    private readonly menuService: MenuService,
    private readonly roleService: RoleService,
    private readonly sseService: SseService,
  ) {}

  @OnEvent(MenuEvents.CHANGED)
  async onMenuChanged({ menuId, type }: MenuChangedEvent): Promise<void> {
    // 菜单（1）和权限（2）上都可能带权限标识，二者变化都要重算；重算会通知全部在线用户，不必再按角色推送
    if (type !== 0) {
      await this.menuService.refreshOnlineUserPerms()
      return
    }
    // 超管的菜单不按关联表过滤，这个菜单没挂到超管角色上时也要通知到
    const roleIds = await this.roleService.findIdsByMenuIds([menuId])
    await this.notifyUsersOfRoles([...roleIds, ROOT_ROLE_ID])
  }

  @OnEvent(MenuEvents.DELETED)
  async onMenuDeleted(): Promise<void> {
    await this.menuService.refreshOnlineUserPerms()
  }

  @OnEvent(RoleEvents.CHANGED)
  async onRoleChanged({ roleId }: RoleChangedEvent): Promise<void> {
    // 权限缓存全部重算，但先不广播。下面只通知这个角色下的人，避免无关用户也弹一次菜单刷新。
    await this.menuService.refreshOnlineUserPerms(false)
    await this.notifyUsersOfRoles([roleId])
  }

  private async notifyUsersOfRoles(roleIds: number[]): Promise<void> {
    const uids = await this.roleService.findUserIdsByRoleIds(roleIds)
    if (uids.length)
      this.sseService.noticeClientToUpdateMenusByUserIds(uids)
  }
}
