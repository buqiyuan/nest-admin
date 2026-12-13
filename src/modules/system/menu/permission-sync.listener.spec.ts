import { describe, expect, it, vi } from 'vitest'

import { ROOT_ROLE_ID } from '~/constants/system.constant'

import { RoleChangedEvent } from '../role/role.events'

import { MenuChangedEvent } from './menu.events'
import { PermissionSyncListener } from './permission-sync.listener'

function createListener() {
  const menuService = {
    refreshOnlineUserPerms: vi.fn(async (_isNoticeUser?: boolean) => {}),
  }
  const roleService = {
    findIdsByMenuIds: vi.fn().mockResolvedValue([3]),
    findUserIdsByRoleIds: vi.fn().mockResolvedValue([7, 8]),
  }
  const sseService = {
    noticeClientToUpdateMenusByUserIds: vi.fn(),
  }
  const listener = new PermissionSyncListener(menuService as any, roleService as any, sseService as any)
  return {
    listener,
    menuService,
    roleService,
    sseService,
  }
}

describe('permissionSyncListener', () => {
  it('only notifies users of the affected roles (and the super admin) when a directory changes', async () => {
    const { listener, menuService, roleService, sseService } = createListener()

    await listener.onMenuChanged(new MenuChangedEvent(10, 0))

    expect(roleService.findIdsByMenuIds).toHaveBeenCalledWith([10])
    expect(roleService.findUserIdsByRoleIds).toHaveBeenCalledWith([3, ROOT_ROLE_ID])
    expect(sseService.noticeClientToUpdateMenusByUserIds).toHaveBeenCalledWith([7, 8])
    expect(menuService.refreshOnlineUserPerms).not.toHaveBeenCalled()
  })

  it.each([1, 2])('recomputes and broadcasts permissions when a node of type %i changes', async (type) => {
    const { listener, menuService, roleService } = createListener()

    await listener.onMenuChanged(new MenuChangedEvent(10, type))

    expect(menuService.refreshOnlineUserPerms).toHaveBeenCalledWith()
    expect(roleService.findUserIdsByRoleIds).not.toHaveBeenCalled()
  })

  it('recomputes and broadcasts permissions after menus are deleted', async () => {
    const { listener, menuService } = createListener()

    await listener.onMenuDeleted()

    expect(menuService.refreshOnlineUserPerms).toHaveBeenCalledWith()
  })

  it('recomputes silently and only notifies the role members when a role changes', async () => {
    const { listener, menuService, roleService, sseService } = createListener()

    await listener.onRoleChanged(new RoleChangedEvent(5))

    expect(menuService.refreshOnlineUserPerms).toHaveBeenCalledWith(false)
    expect(roleService.findUserIdsByRoleIds).toHaveBeenCalledWith([5])
    expect(sseService.noticeClientToUpdateMenusByUserIds).toHaveBeenCalledWith([7, 8])
  })

  it('does not push anything when the role has no members', async () => {
    const { listener, roleService, sseService } = createListener()
    roleService.findUserIdsByRoleIds.mockResolvedValue([])

    await listener.onRoleChanged(new RoleChangedEvent(5))

    expect(sseService.noticeClientToUpdateMenusByUserIds).not.toHaveBeenCalled()
  })
})
