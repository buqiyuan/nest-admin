import { ApiProperty } from '@nestjs/swagger'

import { BaseInfo, NamedRef, toBaseInfo, toNamedRef } from '~/common/model/entity.model'

import { UserEntity } from './user.entity'

export class AccountInfo {
  @ApiProperty({ description: '用户编号' })
  id: number

  @ApiProperty({ description: '用户名' })
  username: string

  @ApiProperty({ description: '昵称' })
  nickname: string

  @ApiProperty({ description: '邮箱' })
  email: string

  @ApiProperty({ description: '手机号' })
  phone: string

  @ApiProperty({ description: '备注' })
  remark: string

  @ApiProperty({ description: '头像' })
  avatar: string

  static from(entity: UserEntity): AccountInfo {
    return {
      id: entity.id,
      username: entity.username,
      nickname: entity.nickname,
      email: entity.email,
      phone: entity.phone,
      remark: entity.remark,
      avatar: entity.avatar,
    }
  }
}

/**
 * 用户列表 / 详情。只白名单输出资料字段，密码、盐、令牌等关联即使被查询带出也不会出现在响应里。
 */
export class UserInfo extends BaseInfo {
  @ApiProperty({ description: '用户名' })
  username: string

  @ApiProperty({ description: '昵称' })
  nickname: string

  @ApiProperty({ description: '头像' })
  avatar: string

  @ApiProperty({ description: 'QQ' })
  qq: string

  @ApiProperty({ description: '邮箱' })
  email: string

  @ApiProperty({ description: '手机号' })
  phone: string

  @ApiProperty({ description: '备注' })
  remark: string

  @ApiProperty({ description: '状态：1启用，0禁用' })
  status: number

  @ApiProperty({ description: '所属部门', nullable: true, type: NamedRef })
  dept: NamedRef | null

  @ApiProperty({
    description: '拥有的角色',
    type: [NamedRef],
  })
  roles: NamedRef[]

  static from(entity: UserEntity): UserInfo {
    return {
      ...toBaseInfo(entity),
      username: entity.username,
      nickname: entity.nickname,
      avatar: entity.avatar,
      qq: entity.qq,
      email: entity.email,
      phone: entity.phone,
      remark: entity.remark,
      status: entity.status,
      dept: entity.dept
        ? toNamedRef(entity.dept)
        : null,
      roles: (entity.roles ?? []).map(toNamedRef),
    }
  }
}
