import { Injectable } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import Redis from 'ioredis'
import { In, IsNull, Not, Repository } from 'typeorm'

import { InjectRedis } from '~/common/decorators/inject-redis.decorator'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { RedisKeys } from '~/constants/cache.constant'
import { ErrorEnum } from '~/constants/error-code.constant'
import { genAuthPermKey, genAuthTokenKey } from '~/helper/genRedisKey'
import { SseService } from '~/modules/sse/sse.service'
import { MenuEntity } from '~/modules/system/menu/menu.entity'
import { containing } from '~/shared/database/query.util'

import { deleteEmptyChildren, generatorMenu, generatorRouters } from '~/utils'
import { isEmpty } from '~/utils/is.util'
import { scanKeys } from '~/utils/redis.util'

import { RoleService } from '../role/role.service'

import { MenuDto, MenuQueryDto, MenuUpdateDto } from './menu.dto'
import { MenuChangedEvent, MenuDeletedEvent, MenuEvents } from './menu.events'

@Injectable()
export class MenuService {
  constructor(
    @InjectRedis() private redis: Redis,
    @InjectRepository(MenuEntity)
    private menuRepository: Repository<MenuEntity>,
    private roleService: RoleService,
    private sseService: SseService,
    private eventEmitter: EventEmitter2,
  ) {}

  /**
   * 获取所有菜单以及权限
   */
  async list({
    name,
    path,
    permission,
    component,
    status,
  }: MenuQueryDto): Promise<MenuEntity[]> {
    const menus = await this.menuRepository.find({
      where: {
        ...(name && {
          name: containing(name),
        }),
        ...(path && {
          path: containing(path),
        }),
        ...(permission && {
          permission: containing(permission),
        }),
        ...(component && {
          component: containing(component),
        }),
        ...(status != null
          ? { status }
          : null),
      },
      order: { orderNo: 'ASC' },
    })
    const menuList = generatorMenu(menus)

    if (!isEmpty(menuList)) {
      deleteEmptyChildren(menuList)
      return menuList
    }
    // 挂不上根的数据组不出树时，退回扁平列表，管理页不至于空白
    return menus
  }

  async create(menu: MenuDto): Promise<void> {
    await this.check(menu)
    const result = await this.menuRepository.save({ ...menu, parentId: menu.parentId || null })
    await this.eventEmitter.emitAsync(MenuEvents.CHANGED, new MenuChangedEvent(result.id, result.type))
  }

  async update(id: number, menu: MenuUpdateDto): Promise<void> {
    await this.check(menu)
    // 更新时前端用 -1 表示挂到根上。新增接口没有这个约定，库里的根是 null。
    const parentId = menu.parentId === -1
      ? null
      : menu.parentId || null
    await this.menuRepository.update(id, { ...menu, parentId })
    // 部分更新可能不带 type，权限同步需要按落库后的类型决定刷新范围
    const { type } = await this.menuRepository.findOneByOrFail({ id })
    await this.eventEmitter.emitAsync(MenuEvents.CHANGED, new MenuChangedEvent(id, type))
  }

  /** 删除菜单及其全部下级。还被角色授权着的菜单不允许删。 */
  async delete(id: number): Promise<void> {
    if (await this.checkRoleByMenuId(id))
      throw new BusinessException(ErrorEnum.MENU_HAS_ASSOCIATED_ROLES)

    const menuIds = [
      id,
      ...await this.findChildMenus(id),
    ]
    await this.menuRepository.delete(menuIds)
    await this.eventEmitter.emitAsync(MenuEvents.DELETED, new MenuDeletedEvent(menuIds))
  }

  /**
   * 根据角色获取所有菜单
   */
  async getMenus(uid: number) {
    const roleIds = await this.roleService.getRoleIdsByUser(uid)
    let menus: MenuEntity[] = []

    if (isEmpty(roleIds))
      return generatorRouters([])

    if (this.roleService.hasAdminRole(roleIds)) {
      menus = await this.menuRepository.find({
        order: { orderNo: 'ASC' },
      })
    }
    else {
      menus = await this.menuRepository
        .createQueryBuilder('menu')
        .innerJoinAndSelect('menu.roles', 'role')
        .andWhere('role.id IN (:...roleIds)', { roleIds })
        .orderBy('menu.order_no', 'ASC')
        .getMany()
    }

    const menuList = generatorRouters(menus)
    return menuList
  }

  /**
   * 检查菜单创建规则是否符合
   */
  async check(dto: Partial<MenuDto>): Promise<void | never> {
    if (dto.type === 2 && !dto.parentId) {
      // 无法直接创建权限，必须有parent
      throw new BusinessException(ErrorEnum.PERMISSION_REQUIRES_PARENT)
    }
    if (dto.type === 1 && dto.parentId) {
      const parent = await this.getMenuItemInfo(dto.parentId)
      if (isEmpty(parent))
        throw new BusinessException(ErrorEnum.PARENT_MENU_NOT_FOUND)

      if (parent && parent.type === 1) {
        // 当前新增为菜单但父节点也为菜单时为非法操作
        throw new BusinessException(
          ErrorEnum.ILLEGAL_OPERATION_DIRECTORY_PARENT,
        )
      }
    }
  }

  /**
   * 这个菜单下面要一起删掉的节点 id，包含子目录、菜单和权限。
   * 权限没有下级；目录和菜单会继续往下收。
   */
  async findChildMenus(mid: number): Promise<number[]> {
    const ids: number[] = []
    const menus = await this.menuRepository.findBy({ parentId: mid })
    for (const menu of menus) {
      if (menu.type !== 2)
        ids.push(...await this.findChildMenus(menu.id))
      ids.push(menu.id)
    }
    return ids
  }

  /**
   * 获取某个菜单的信息
   * @param mid menu id
   */
  async getMenuItemInfo(mid: number): Promise<MenuEntity | null> {
    return this.menuRepository.findOneBy({ id: mid })
  }

  /**
   * 获取某个菜单以及关联的父菜单的信息
   */
  async getMenuItemAndParentInfo(mid: number) {
    const menu = await this.menuRepository.findOneByOrFail({ id: mid })
    let parentMenu: MenuEntity | null = null
    if (menu.parentId)
      parentMenu = await this.menuRepository.findOneBy({ id: menu.parentId })

    return { menu, parentMenu }
  }

  /**
   * 查找节点路由是否存在
   */
  async findRouterExist(path: string): Promise<boolean> {
    return this.menuRepository.existsBy({ path })
  }

  /**
   * 获取当前用户的所有权限
   */
  async getPermissions(uid: number): Promise<string[]> {
    const roleIds = await this.roleService.getRoleIdsByUser(uid)
    let result: MenuEntity[]
    if (this.roleService.hasAdminRole(roleIds)) {
      result = await this.menuRepository.findBy({
        permission: Not(IsNull()),
        type: In([1, 2]),
      })
    }
    else {
      if (isEmpty(roleIds))
        return []

      result = await this.menuRepository
        .createQueryBuilder('menu')
        .innerJoinAndSelect('menu.roles', 'role')
        .andWhere('role.id IN (:...roleIds)', { roleIds })
        .andWhere('menu.type IN (1,2)')
        .andWhere('menu.permission IS NOT NULL')
        .getMany()
    }
    // 目录（type 0）没有权限标识。菜单和按钮上的 permission 可以是逗号分隔的多个值。
    const permissions = result.flatMap(e => e.permission
      ? e.permission.split(',')
      : [])
    return [
      ...new Set(permissions),
    ]
  }

  /**
   * 刷新指定用户ID的权限
   */
  async refreshPerms(uid: number): Promise<void> {
    const perms = await this.getPermissions(uid)
    const online = await this.redis.get(genAuthTokenKey(uid))
    if (online) {
      // 判断是否在线
      await this.redis.set(genAuthPermKey(uid), JSON.stringify(perms))

      this.sseService.noticeClientToUpdateMenusByUserIds([uid])
    }
  }

  /**
   * 重算在线用户的权限缓存。
   * isNoticeUser 为 false 时只更新 Redis，不广播。角色变更会自己挑人推 SSE。
   */
  async refreshOnlineUserPerms(isNoticeUser = true): Promise<void> {
    const onlineUserKeys = await scanKeys(this.redis, genAuthTokenKey('*'))
    if (!onlineUserKeys.length)
      return

    const uids = await Promise.all(onlineUserKeys
      .map(i => Number.parseInt(i.split(RedisKeys.AUTH_TOKEN_PREFIX)[1]))
      .filter(i => i)
      .map(async (uid) => {
        const perms = await this.getPermissions(uid)
        await this.redis.set(genAuthPermKey(uid), JSON.stringify(perms))
        return uid
      }))
    if (isNoticeUser)
      this.sseService.noticeClientToUpdateMenusByUserIds(uids)
  }

  /**
   * 根据菜单ID查找是否有关联角色
   */
  async checkRoleByMenuId(id: number): Promise<boolean> {
    return this.menuRepository.exists({
      where: {
        roles: {
          id,
        },
      },
    })
  }
}
