import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'

import { Between, LessThan, Repository } from 'typeorm'
import { paginateRaw } from '~/helper/paginate'

import { containing } from '~/shared/database/query.util'
import { getIpAddress } from '~/utils/ip.util'
import { parseUserAgent } from '~/utils/ua.util'

import { LoginLogQueryDto } from '../dto/log.dto'
import { LoginLogEntity } from '../entities/login-log.entity'
import { LoginLogInfo } from '../models/log.model'

/** getRawMany 的一行：列名是「别名_列名」 */
interface LoginLogRow {
  login_log_id: number
  login_log_ip: string
  login_log_address: string
  login_log_ua: string
  login_log_created_at: string
  user_username: string
}

function parseLoginLog(e: LoginLogRow): LoginLogInfo {
  const { os, browser } = parseUserAgent(e.login_log_ua)

  return {
    id: e.login_log_id,
    ip: e.login_log_ip,
    address: e.login_log_address,
    os,
    browser,
    username: e.user_username,
    time: e.login_log_created_at,
  }
}

@Injectable()
export class LoginLogService {
  private readonly logger = new Logger(LoginLogService.name)

  constructor(
    @InjectRepository(LoginLogEntity)
    private loginLogRepository: Repository<LoginLogEntity>,

  ) {}

  async create(uid: number, ip: string, ua: string): Promise<void> {
    try {
      const address = await getIpAddress(ip)

      await this.loginLogRepository.save({
        ip,
        ua,
        address,
        user: { id: uid },
      })
    }
    catch (e) {
      // 登录日志写入失败不影响登录
      this.logger.error('写入登录日志失败', e)
    }
  }

  async list({
    page,
    pageSize,
    username,
    ip,
    address,
    time,
  }: LoginLogQueryDto) {
    const queryBuilder = await this.loginLogRepository
      .createQueryBuilder('login_log')
      .innerJoinAndSelect('login_log.user', 'user')
      .where({
        ...(ip && {
          ip: containing(ip),
        }),
        ...(address && {
          address: containing(address),
        }),
        ...(time && {
          createdAt: Between(time[0], time[1]),
        }),
        ...(username && {
          user: {
            username: containing(username),
          },
        }),
      })
      .orderBy('login_log.created_at', 'DESC')

    // 要同时读 login_log_* 和 user_username。实体结果不会把关联列摊成这种别名，所以走 raw。
    const rows = await paginateRaw<LoginLogRow>(queryBuilder, {
      page,
      pageSize,
    })
    return rows.map(parseLoginLog)
  }

  async clearLog(): Promise<void> {
    await this.loginLogRepository.clear()
  }

  async clearLogBeforeTime(time: Date): Promise<void> {
    await this.loginLogRepository.delete({
      createdAt: LessThan(time),
    })
  }
}
