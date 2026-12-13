import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { RoleModule } from '../role/role.module'

import { MenuController } from './menu.controller'
import { MenuEntity } from './menu.entity'
import { MenuService } from './menu.service'
import { PermissionSyncListener } from './permission-sync.listener'

const providers = [MenuService]

@Module({
  imports: [
    TypeOrmModule.forFeature([MenuEntity]),
    RoleModule,
  ],
  controllers: [MenuController],
  providers: [...providers, PermissionSyncListener],
  exports: [TypeOrmModule, ...providers],
})
export class MenuModule {}
