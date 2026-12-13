import { describe, expect, it } from 'vitest'

import { MenuEntity } from '~/modules/system/menu/menu.entity'

import { generatorMenu, generatorRouters } from './permission.util'

function menu(partial: Partial<MenuEntity> & Pick<MenuEntity, 'id' | 'type'>): MenuEntity {
  return {
    parentId: null,
    name: `menu-${partial.id}`,
    path: `path-${partial.id}`,
    permission: '',
    icon: 'icon',
    orderNo: partial.id,
    component: `comp-${partial.id}`,
    isExt: false,
    extOpenMode: 1,
    keepAlive: 1,
    show: 1,
    activeMenu: '',
    status: 1,
    ...partial,
  } as MenuEntity
}

describe('generatorRouters', () => {
  const menus = [
    menu({
      id: 1,
      type: 0,
      path: '/sys',
      name: '系统',
    }),
    menu({
      id: 2,
      type: 1,
      parentId: 1,
      path: 'user',
      component: 'sys/user',
    }),
    menu({
      id: 3,
      type: 2,
      parentId: 2,
      permission: 'system:user:list',
    }),
    menu({
      id: 4,
      type: 1,
      parentId: 1,
      path: 'hidden',
      status: 0,
    }),
    menu({
      id: 5,
      type: 1,
      path: '/dash',
      component: 'dashboard',
    }),
    menu({
      id: 6,
      type: 1,
      path: 'https://example.com',
      component: 'ignored',
    }),
    menu({
      id: 7,
      type: 0,
      status: 0,
      path: '/off',
    }),
    menu({
      id: 8,
      type: 1,
      parentId: 7,
      path: 'still-there',
    }),
  ]

  it('builds sidebar routes and drops permissions, disabled branches, and external components', () => {
    const routes = generatorRouters(menus)

    expect(routes.map(route => route.id)).toEqual([1, 5, 6])
    expect(routes[0]).toMatchObject({
      path: '/sys',
      redirect: '/sys/user',
      component: 'comp-1',
    })
    expect(routes[0].children?.map(route => route.id)).toEqual([2])
    expect(routes[0].children?.[0].component).toBe('sys/user')
    expect(routes[1]).toMatchObject({ path: '/dash', component: 'dashboard' })
    expect(routes[1].children).toBeUndefined()
    expect(routes[2].path).toBe('https://example.com')
    expect(routes[2].component).toBeUndefined()
  })

  it('keeps an absolute child path as the directory redirect', () => {
    const routes = generatorRouters([
      menu({ id: 1, type: 0, path: '/sys' }),
      menu({
        id: 2,
        type: 1,
        parentId: 1,
        path: '/user/list',
      }),
    ])

    expect(routes[0].redirect).toBe('/user/list')
  })

  it('treats parentId 0 as a root, same as a missing parent', () => {
    const routes = generatorRouters([
      menu({
        id: 9,
        type: 1,
        parentId: 0,
        path: '/zero',
      }),
    ])

    expect(routes.map(route => route.id)).toEqual([9])
  })
})

describe('generatorMenu', () => {
  it('keeps disabled nodes and button permissions, and sets pid to the node id', () => {
    const rows = generatorMenu([
      menu({
        id: 1,
        type: 0,
        status: 0,
        path: '/off',
      }),
      menu({
        id: 8,
        type: 1,
        parentId: 1,
        path: 'still-there',
      }),
      menu({
        id: 3,
        type: 2,
        parentId: 8,
        permission: 'system:user:list',
      }),
      menu({ id: 10, type: 2, permission: 'orphan' }),
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 1, pid: 1, status: 0 })
    expect(rows[0].children).toMatchObject([
      {
        id: 8,
        pid: 8,
        children: [
          { id: 3, pid: 3, permission: 'system:user:list' },
        ],
      },
    ])
    expect(rows[0].children?.[0].children?.[0]).toBeDefined()
    expect(rows[0].children?.[0].children?.[0].children).toBeUndefined()
  })
})
