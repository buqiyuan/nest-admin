import { describe, expect, it } from 'vitest'

import { Pagination } from '~/helper/paginate/pagination'
import { DeptInfo } from '~/modules/system/dept/dept.model'
import { TaskLogInfo } from '~/modules/system/log/models/log.model'
import { UserInfo } from '~/modules/user/user.model'

const timestamps = {
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
}

describe('response models', () => {
  it('userInfo whitelists profile fields and never exposes credentials or tokens', () => {
    const entity = {
      id: 1,
      ...timestamps,
      username: 'admin',
      password: 'scrypt$hash',
      psalt: 'salt',
      nickname: 'Admin',
      avatar: '',
      qq: '',
      email: 'a@b.c',
      phone: '',
      remark: '',
      status: 1,
      dept: { id: 2, name: '研发部', users: [] },
      roles: [
        {
          id: 1,
          name: '超级管理员',
          menus: [
            { id: 9 },
          ],
        },
      ],
      accessTokens: [
        { id: 'token', value: 'jwt' },
      ],
    }

    const info = UserInfo.from(entity as any)

    expect(info).not.toHaveProperty('password')
    expect(info).not.toHaveProperty('psalt')
    expect(info).not.toHaveProperty('accessTokens')
    expect(info.dept).toEqual({ id: 2, name: '研发部' })
    expect(info.roles).toEqual([
      { id: 1, name: '超级管理员' },
    ])
  })

  it('userInfo reports a user without department as null', () => {
    expect(UserInfo.from({ id: 1, ...timestamps, dept: null } as any).dept).toBeNull()
  })

  it('deptInfo derives parentId from the tree and omits empty children', () => {
    const tree = {
      id: 1,
      ...timestamps,
      name: '总部',
      orderNo: 0,
      children: [
        {
          id: 2,
          ...timestamps,
          name: '研发部',
          orderNo: 1,
          children: [],
        },
      ],
    }

    const [root] = [
      DeptInfo.from(tree as any),
    ]

    expect(root.parentId).toBeNull()
    expect(root.children?.[0]).toMatchObject({ id: 2, parentId: 1 })
    expect(root.children?.[0]).not.toHaveProperty('children')
  })

  it('taskLogInfo keeps only a reference to the task', () => {
    const log = {
      id: 5,
      ...timestamps,
      status: 1,
      detail: null,
      consumeTime: 12,
      task: { id: 3, name: 'cleanup', cron: '* * * * *' },
    }

    expect(TaskLogInfo.from(log as any).task).toEqual({ id: 3, name: 'cleanup' })
  })

  it('pagination.map converts items and keeps the page metadata', () => {
    const meta = {
      itemCount: 1,
      totalItems: 11,
      itemsPerPage: 10,
      totalPages: 2,
      currentPage: 2,
    }
    const page = new Pagination([
      { id: 1 },
    ], meta).map(item => ({ key: item.id }))

    expect(page).toBeInstanceOf(Pagination)
    expect(page.items).toEqual([
      { key: 1 },
    ])
    expect(page.meta).toBe(meta)
  })
})
