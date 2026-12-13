import type { Relation } from 'typeorm'
import { Column, Entity, ManyToMany } from 'typeorm'

import { CompleteEntity } from '~/common/entity/common.entity'

import { RoleEntity } from '../role/role.entity'

@Entity({ name: 'sys_menu' })
export class MenuEntity extends CompleteEntity {
  /** 顶级节点为 null */
  @Column({ name: 'parent_id', type: 'int', nullable: true })
  parentId: number | null

  @Column()
  name: string

  @Column({ nullable: true })
  path: string

  @Column({ nullable: true })
  permission: string

  /** 0 目录，1 菜单，2 权限。和 MenuDto 里的枚举是同一套数，不要对调。 */
  @Column({ type: 'smallint', default: 0 })
  type: number

  @Column({ nullable: true, default: '' })
  icon: string

  @Column({
    name: 'order_no',
    type: 'int',
    nullable: true,
    default: 0,
  })
  orderNo: number

  @Column({ name: 'component', nullable: true })
  component: string

  @Column({ name: 'is_ext', type: 'boolean', default: false })
  isExt: boolean

  @Column({ name: 'ext_open_mode', type: 'smallint', default: 1 })
  extOpenMode: number

  @Column({ name: 'keep_alive', type: 'smallint', default: 1 })
  keepAlive: number

  @Column({ type: 'smallint', default: 1 })
  show: number

  @Column({ name: 'active_menu', nullable: true })
  activeMenu: string

  @Column({ type: 'smallint', default: 1 })
  status: number

  @ManyToMany(() => RoleEntity, role => role.menus, {
    onDelete: 'CASCADE',
  })
  roles: Relation<RoleEntity[]>
}
