import { CacheInterceptor, CacheKey, CacheTTL } from '@nestjs/cache-manager'
import {
  Controller,
  Get,
  UseInterceptors,
} from '@nestjs/common'
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger'

import { definePermission, Perm } from '~/modules/auth/decorators/permission.decorator'

import { OverviewSpaceInfo } from './overview.dto'
import { NetDiskOverviewService } from './overview.service'

export const permissions = definePermission('netdisk:overview', {
  DESC: 'desc',
} as const)

@ApiTags('NetDiskOverview - 网盘概览模块')
@Controller('overview')
export class NetDiskOverviewController {
  constructor(private overviewService: NetDiskOverviewService) {}

  @Get('desc')
  @CacheKey('netdisk_overview_desc')
  // cache-manager 7 的 TTL 单位是毫秒
  @CacheTTL(60 * 60 * 1000)
  @UseInterceptors(CacheInterceptor)
  @ApiOperation({ summary: '获取网盘空间数据统计（仅七牛驱动支持）' })
  @ApiOkResponse({ type: OverviewSpaceInfo })
  @Perm(permissions.DESC)
  async space(): Promise<OverviewSpaceInfo> {
    return this.overviewService.getMonthlyOverview()
  }
}
