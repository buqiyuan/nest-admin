export const MenuEvents = {
  CHANGED: 'menu.changed',
  DELETED: 'menu.deleted',
} as const

/** 新增或修改了一个菜单节点 */
export class MenuChangedEvent {
  constructor(
    readonly menuId: number,
    /** 0 目录，1 菜单，2 权限 */
    readonly type: number,
  ) {}
}

/** 删除了一批菜单节点（含被连带删除的下级） */
export class MenuDeletedEvent {
  constructor(readonly menuIds: number[]) {}
}
