import { ApiProperty } from '@nestjs/swagger'

import { AuditedInfo, toAuditedInfo } from '~/common/model/entity.model'

import { MenuEntity } from './menu.entity'

/** 菜单管理页的树节点 */
export class MenuItemInfo extends AuditedInfo {
  @ApiProperty({ description: '上级菜单编号，顶级为 null', nullable: true, type: Number })
  parentId: number | null

  @ApiProperty({ description: '节点自身编号（历史字段，等于 id，不是上级编号）', required: false })
  pid?: number

  @ApiProperty({ description: '名称' })
  name: string

  @ApiProperty({ description: '路由地址' })
  path: string

  @ApiProperty({ description: '权限标识' })
  permission: string

  @ApiProperty({ description: '类型：0 目录，1 菜单，2 权限' })
  type: number

  @ApiProperty({ description: '图标' })
  icon: string

  @ApiProperty({ description: '排序' })
  orderNo: number

  @ApiProperty({ description: '组件路径' })
  component: string

  @ApiProperty({ description: '是否外链' })
  isExt: boolean

  @ApiProperty({ description: '外链打开方式：1 新窗口，2 内嵌' })
  extOpenMode: number

  @ApiProperty({ description: '是否缓存：1 是，0 否' })
  keepAlive: number

  @ApiProperty({ description: '是否显示：1 是，0 否' })
  show: number

  @ApiProperty({ description: '隐藏菜单时高亮的菜单' })
  activeMenu: string

  @ApiProperty({ description: '状态：1启用，0禁用' })
  status: number

  @ApiProperty({
    description: '下级节点；没有下级时不返回该字段',
    type: () => [MenuItemInfo],
    required: false,
  })
  children?: MenuItemInfo[]

  static from(node: MenuEntity & { pid?: number, children?: MenuEntity[] }): MenuItemInfo {
    return {
      ...toAuditedInfo(node),
      parentId: node.parentId,
      ...(node.pid !== undefined && { pid: node.pid }),
      name: node.name,
      path: node.path,
      permission: node.permission,
      type: node.type,
      icon: node.icon,
      orderNo: node.orderNo,
      component: node.component,
      isExt: node.isExt,
      extOpenMode: node.extOpenMode,
      keepAlive: node.keepAlive,
      show: node.show,
      activeMenu: node.activeMenu,
      status: node.status,
      ...(node.children?.length && {
        children: node.children.map(child => MenuItemInfo.from(child)),
      }),
    }
  }
}

/** 菜单详情：节点本身及其上级 */
export class MenuInfo {
  @ApiProperty({ type: MenuItemInfo })
  menu: MenuItemInfo

  @ApiProperty({ type: MenuItemInfo, nullable: true })
  parentMenu: MenuItemInfo | null
}
