import { ApiProperty } from '@nestjs/swagger'

import { AuditedInfo, toAuditedInfo } from '~/common/model/entity.model'

import { RoleEntity } from './role.entity'

/** 角色列表项 */
export class RoleItem extends AuditedInfo {
  @ApiProperty({ description: '角色名' })
  name: string

  @ApiProperty({ description: '角色标识' })
  value: string

  @ApiProperty({ description: '角色描述' })
  remark: string

  @ApiProperty({ description: '状态：1启用，0禁用' })
  status: number

  @ApiProperty({ description: '是否为新用户的默认角色' })
  default: boolean

  static from(entity: RoleEntity): RoleItem {
    return {
      ...toAuditedInfo(entity),
      name: entity.name,
      value: entity.value,
      remark: entity.remark,
      status: entity.status,
      default: entity.default,
    }
  }
}

/** 角色详情：额外带上已授权的菜单 / 权限编号，供编辑表单回显 */
export class RoleInfo extends RoleItem {
  @ApiProperty({
    description: '已授权的菜单、权限编号',
    type: [Number],
  })
  menuIds: number[]

  static fromWithMenus(entity: RoleEntity, menuIds: number[]): RoleInfo {
    return {
      ...RoleItem.from(entity),
      menuIds,
    }
  }
}
