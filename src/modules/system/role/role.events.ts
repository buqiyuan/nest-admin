export const RoleEvents = {
  CHANGED: 'role.changed',
} as const

/** 角色被修改或删除，其授权的菜单、权限可能已经变化 */
export class RoleChangedEvent {
  constructor(readonly roleId: number) {}
}
