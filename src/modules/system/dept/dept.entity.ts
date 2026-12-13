import type { Relation } from 'typeorm'
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger'
import {
  Column,
  Entity,
  OneToMany,

  Tree,
  TreeChildren,
  TreeParent,
} from 'typeorm'

import { CompleteEntity } from '~/common/entity/common.entity'

import { UserEntity } from '../../user/user.entity'

@Entity({ name: 'sys_dept' })
@Tree('materialized-path')
export class DeptEntity extends CompleteEntity {
  @Column()
  @ApiProperty({ description: '部门名称' })
  name: string

  @Column({ nullable: true, default: 0 })
  @ApiProperty({ description: '排序' })
  orderNo: number

  @TreeChildren({ cascade: true })
  children: DeptEntity[]

  /** 删掉上级时把 parent 置空，不级联删子部门。删除接口会先拒绝「还有子部门」的请求。 */
  @TreeParent({ onDelete: 'SET NULL' })
  parent?: DeptEntity | null

  @ApiHideProperty()
  @OneToMany(() => UserEntity, user => user.dept)
  users: Relation<UserEntity[]>
}
