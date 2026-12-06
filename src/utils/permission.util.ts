import { ForbiddenException } from '@nestjs/common'

import { envBoolean } from '~/global/env'
import { MenuEntity } from '~/modules/system/menu/menu.entity'
import { isExternal } from '~/utils/is.util'

import { uniqueSlash } from './tool.util'

export interface RouteRecordRaw {
  id: number
  path: string
  name: string
  component?: string
  redirect?: string
  meta: {
    title: string
    icon: string
    isExt: boolean
    extOpenMode: number
    type: number
    orderNo: number
    show: number
    activeMenu: string
    status: number
    keepAlive: number
  }
  children?: RouteRecordRaw[]
}

/** 外链只把地址交给前端，本地页面才需要 component。 */
function createRoute(menu: MenuEntity): RouteRecordRaw {
  const meta: RouteRecordRaw['meta'] = {
    title: menu.name,
    icon: menu.icon,
    isExt: menu.isExt,
    extOpenMode: menu.extOpenMode,
    type: menu.type,
    orderNo: menu.orderNo,
    show: menu.show,
    activeMenu: menu.activeMenu,
    status: menu.status,
    keepAlive: menu.keepAlive,
  }

  if (isExternal(menu.path)) {
    return {
      id: menu.id,
      path: menu.path,
      name: menu.name,
      meta,
    }
  }

  // 目录的 component 在 name 前面，菜单相反。两边的 JSON 字段顺序不一样，别并成一种。
  if (menu.type === 0) {
    return {
      id: menu.id,
      path: menu.path,
      component: menu.component,
      name: menu.name,
      meta,
    }
  }

  return {
    id: menu.id,
    path: menu.path,
    name: menu.name,
    component: menu.component,
    meta,
  }
}

/**
 * 当前这一层该不该收下这个节点。
 * 传入的 menus 是扁平列表，每一层都整表扫一遍，靠 parentId 对上父节点。
 * 根节点用 !parentId 判断，所以 parentId 为 0 也会被当成根，不要改成 == null。
 */
function inCurrentLevel(menu: MenuEntity, parent: MenuEntity | null): boolean {
  if (!parent)
    return !menu.parentId

  return parent.id === menu.parentId
}

/** 子路由 path 不是绝对路径时，拼到父路径上，并收掉重复的斜杠。 */
function joinRoutePath(path: string, parentPath: string): string {
  return uniqueSlash(path.startsWith('/')
    ? path
    : `/${parentPath}/${path}`)
}

/**
 * 把扁平菜单收成前端路由。
 *
 * 按钮权限（type 2）不是路由。status 为假的节点整支都不出现，
 * 它的子节点因为挂在 parentId 上，也不会从根上冒出来。
 * show 只决定前端显不显示，这里不过滤。
 * 只有目录（type 0）继续往下收；菜单（type 1）到此为止，下面只应挂权限。
 * 目录有子路由时，redirect 指向第一个子路由，前端进目录才有落点。
 * 同一层的顺序就是数组顺序，排序在查询里按 orderNo 做完。
 */
function filterAsyncRoutes(menus: MenuEntity[], parent: MenuEntity | null): RouteRecordRaw[] {
  const routes: RouteRecordRaw[] = []

  for (const menu of menus) {
    if (menu.type === 2 || !menu.status)
      continue
    if (menu.type !== 0 && menu.type !== 1)
      continue
    if (!inCurrentLevel(menu, parent))
      continue

    const route = createRoute(menu)
    if (menu.type === 0) {
      const children = filterAsyncRoutes(menus, menu)
      if (children.length > 0) {
        route.redirect = joinRoutePath(children[0].path, route.path)
        route.children = children
      }
    }
    routes.push(route)
  }

  return routes
}

/** 登录后侧边栏用的路由。 */
export function generatorRouters(menus: MenuEntity[]) {
  return filterAsyncRoutes(menus, null)
}

/** 菜单管理表格上的一行。pid 是后补的，children 只在目录和菜单上有。 */
type MenuTableRow = MenuEntity & {
  pid: number
  children?: MenuTableRow[]
}

/**
 * 菜单管理页用的树，和路由不是同一套规则。
 * 禁用项留着，否则没法重新打开。目录和菜单都继续往下找，按钮权限挂在菜单下。
 * 根上的按钮权限没有归属，不进这棵树。
 * pid 等于节点自己的 id，不是 parentId。这是已经对外的字段，不要顺手改成父级。
 */
function filterMenuToTable(menus: MenuEntity[], parent: MenuEntity | null): MenuTableRow[] {
  const rows: MenuTableRow[] = []

  for (const menu of menus) {
    if (!inCurrentLevel(menu, parent))
      continue
    if (menu.type === 2 && !parent)
      continue
    if (menu.type !== 0 && menu.type !== 1 && menu.type !== 2)
      continue

    // 展开后是普通对象，不再是实体实例。调用方要的是字段，不是 TypeORM 的方法。
    const row = { ...menu } as MenuTableRow
    if (menu.type === 0 || menu.type === 1)
      row.children = filterMenuToTable(menus, menu)

    row.pid = menu.id
    rows.push(row)
  }

  return rows
}

/** 菜单管理表格用的树。 */
export function generatorMenu(menu: MenuEntity[]) {
  return filterMenuToTable(menu, null)
}

/**
 * IS_DEMO 打开时拒绝这次操作。
 * 名字容易让人以为 DEMO_MODE 也算，其实不是。DEMO_MODE 只锁内置管理员的账号和密码。
 */
export function checkIsDemoMode() {
  if (envBoolean('IS_DEMO'))
    throw new ForbiddenException('演示模式下不允许操作')
}
