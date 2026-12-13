import { Injectable } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectEntityManager, InjectRepository } from '@nestjs/typeorm'
import { EntityManager, In, Repository } from 'typeorm'
import { PagerDto } from '~/common/dto/pager.dto'

import { BusinessException } from '~/common/exceptions/biz.exception'
import { ErrorEnum } from '~/constants/error-code.constant'
import { ROOT_ROLE_ID } from '~/constants/system.constant'
import { paginate } from '~/helper/paginate'
import { Pagination } from '~/helper/paginate/pagination'
import { MenuEntity } from '~/modules/system/menu/menu.entity'
import { RoleEntity } from '~/modules/system/role/role.entity'
import { assertUnique, containing } from '~/shared/database/query.util'
import { isEmpty } from '~/utils/is.util'

import { RoleDto, RoleQueryDto, RoleUpdateDto } from './role.dto'
import { RoleChangedEvent, RoleEvents } from './role.events'

@Injectable()
export class RoleService {
  constructor(
    @InjectRepository(RoleEntity)
    private roleRepository: Repository<RoleEntity>,
    @InjectRepository(MenuEntity)
    private menuRepository: Repository<MenuEntity>,
    @InjectEntityManager() private entityManager: EntityManager,
    private eventEmitter: EventEmitter2,
  ) {}

  /**
   * 列举所有角色：除去超级管理员
   */
  async findAll({
    page,
    pageSize,
  }: PagerDto): Promise<Pagination<RoleEntity>> {
    return paginate(this.roleRepository, { page, pageSize })
  }

  /**
   * 查询角色列表
   */
  async list({
    page,
    pageSize,
    name,
    value,
    remark,
    status,
  }: RoleQueryDto): Promise<Pagination<RoleEntity>> {
    const queryBuilder = await this.roleRepository
      .createQueryBuilder('role')
      .where({
        ...(name
          ? {
              name: containing(name),
            }
          : null),
        ...(value
          ? {
              value: containing(value),
            }
          : null),
        ...(remark
          ? {
              remark: containing(remark),
            }
          : null),
        ...(status != null
          ? { status }
          : null),
      })

    return paginate<RoleEntity>(queryBuilder, {
      page,
      pageSize,
    })
  }

  /**
   * 根据角色获取角色信息
   */
  /** 角色及其已授权的菜单编号；角色不存在时抛出 EntityNotFoundError（统一转换为 1107） */
  async info(id: number): Promise<{ role: RoleEntity, menuIds: number[] }> {
    const role = await this.roleRepository.findOneByOrFail({ id })
    const menus = await this.menuRepository.find({
      where: {
        roles: { id },
      },
      select: {
        id: true,
      },
    })

    return {
      role,
      menuIds: menus.map(m => m.id),
    }
  }

  async delete(id: number): Promise<void> {
    if (id === ROOT_ROLE_ID)
      throw new BusinessException(ErrorEnum.SYSTEM_BUILTIN_FUNCTION_NOT_ALLOWED)
    if (await this.checkUserByRoleId(id))
      throw new BusinessException(ErrorEnum.ROLE_HAS_ASSOCIATED_USERS)

    await this.roleRepository.delete(id)
    await this.eventEmitter.emitAsync(RoleEvents.CHANGED, new RoleChangedEvent(id))
  }

  /**
   * 增加角色
   */
  async create({ menuIds, ...data }: RoleDto): Promise<{ roleId: number }> {
    await this.assertUniqueFields(data)
    const role = await this.roleRepository.save({
      ...data,
      menus: menuIds
        ? await this.menuRepository.findBy({
            id: In(menuIds),
          })
        : [],
    })

    return { roleId: role.id }
  }

  /**
   * 更新角色信息
   * 如果传入的menuIds为空，则清空sys_role_menus表中存有的关联数据，参考新增
   */
  async update(id: number, { menuIds, ...data }: RoleUpdateDto): Promise<void> {
    await this.assertUniqueFields(data, id)
    await this.entityManager.transaction(async (manager) => {
      await manager.update(RoleEntity, id, data)
      const role = await manager.findOneBy(RoleEntity, { id })
      if (!role)
        throw new BusinessException(ErrorEnum.REQUESTED_RESOURCE_NOT_FOUND)
      role.menus = menuIds?.length
        ? await manager.findBy(MenuEntity, {
            id: In(menuIds),
          })
        : []
      await manager.save(role)
    })
    await this.eventEmitter.emitAsync(RoleEvents.CHANGED, new RoleChangedEvent(id))
  }

  /** 角色名称与角色标识在库中都有唯一索引，这里提前给出具体提示 */
  private async assertUniqueFields({ name, value }: Partial<RoleDto>, excludeId?: number) {
    await assertUnique(this.roleRepository, { name }, '已存在相同名称的角色', excludeId)
    await assertUnique(this.roleRepository, { value }, '已存在相同标识的角色', excludeId)
  }

  /**
   * 根据用户id查找角色信息
   */
  async getRoleIdsByUser(id: number): Promise<number[]> {
    const roles = await this.roleRepository.find({
      where: {
        users: { id },
      },
    })

    if (!isEmpty(roles))
      return roles.map(r => r.id)

    return []
  }

  async getRoleValues(ids: number[]): Promise<string[]> {
    if (isEmpty(ids))
      return []

    return (
      await this.roleRepository.findBy({
        id: In(ids),
      })
    ).map(r => r.value)
  }

  /**
   * 按用户当前的角色绑定取值。鉴权使用该结果，而不是 JWT 自带的 roles。
   */
  async getRoleValuesByUser(uid: number): Promise<string[]> {
    const roleIds = await this.getRoleIdsByUser(uid)
    return this.getRoleValues(roleIds)
  }

  async isAdminRoleByUser(uid: number): Promise<boolean> {
    const roles = await this.roleRepository.find({
      where: {
        users: { id: uid },
      },
    })

    if (!isEmpty(roles)) {
      return roles.some(
        r => r.id === ROOT_ROLE_ID,
      )
    }
    return false
  }

  hasAdminRole(rids: number[]): boolean {
    return rids.includes(ROOT_ROLE_ID)
  }

  /** 授权了这些菜单的角色 ID */
  async findIdsByMenuIds(menuIds: number[]): Promise<number[]> {
    const roles = await this.roleRepository.find({
      where: {
        menus: {
          id: In(menuIds),
        },
      },
      select: { id: true },
    })
    return roles.map(r => r.id)
  }

  /** 拥有这些角色的用户 ID（去重） */
  async findUserIdsByRoleIds(roleIds: number[]): Promise<number[]> {
    const roles = await this.roleRepository.find({
      where: {
        id: In(roleIds),
      },
      relations: { users: true },
      select: {
        id: true,
        users: { id: true },
      },
    })
    return [
      ...new Set(roles.flatMap(r => r.users.map(u => u.id))),
    ]
  }

  /**
   * 根据角色ID查找是否有关联用户
   */
  async checkUserByRoleId(id: number): Promise<boolean> {
    return this.roleRepository.exists({
      where: {
        users: {
          roles: { id },
        },
      },
    })
  }
}
