import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  Query,
} from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { ApiResult } from '~/common/decorators/api-result.decorator'
import { IdParam } from '~/common/decorators/id-param.decorator'
import { ApiSecurityAuth } from '~/common/decorators/swagger.decorator'
import { definePermission, getDefinePermissions, Perm } from '~/modules/auth/decorators/permission.decorator'

import { MenuDto, MenuQueryDto, MenuUpdateDto } from './menu.dto'
import { MenuInfo, MenuItemInfo } from './menu.model'
import { MenuService } from './menu.service'

export const permissions = definePermission('system:menu', {
  LIST: 'list',
  CREATE: 'create',
  READ: 'read',
  UPDATE: 'update',
  DELETE: 'delete',
} as const)

@ApiTags('System - 菜单权限模块')
@ApiSecurityAuth()
@Controller('menus')
export class MenuController {
  constructor(private menuService: MenuService) {}

  @Get()
  @ApiOperation({ summary: '获取所有菜单列表' })
  @ApiResult({
    type: [MenuItemInfo],
  })
  @Perm(permissions.LIST)
  async list(@Query() dto: MenuQueryDto): Promise<MenuItemInfo[]> {
    return (await this.menuService.list(dto)).map(node => MenuItemInfo.from(node))
  }

  @Get(':id')
  @ApiOperation({ summary: '获取菜单或权限信息' })
  @ApiResult({ type: MenuInfo })
  @Perm(permissions.READ)
  async info(@IdParam() id: number): Promise<MenuInfo> {
    const { menu, parentMenu } = await this.menuService.getMenuItemAndParentInfo(id)
    return {
      menu: MenuItemInfo.from(menu),
      parentMenu: parentMenu
        ? MenuItemInfo.from(parentMenu)
        : null,
    }
  }

  @Post()
  @ApiOperation({ summary: '新增菜单或权限' })
  @Perm(permissions.CREATE)
  async create(@Body() dto: MenuDto): Promise<void> {
    await this.menuService.create(dto)
  }

  @Put(':id')
  @ApiOperation({ summary: '更新菜单或权限' })
  @Perm(permissions.UPDATE)
  async update(@IdParam() id: number, @Body() dto: MenuUpdateDto): Promise<void> {
    await this.menuService.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除菜单或权限' })
  @Perm(permissions.DELETE)
  async delete(@IdParam() id: number): Promise<void> {
    await this.menuService.delete(id)
  }

  @Get('permissions')
  @ApiOperation({ summary: '获取后端定义的所有权限集' })
  async getPermissions(): Promise<string[]> {
    return getDefinePermissions()
  }
}
