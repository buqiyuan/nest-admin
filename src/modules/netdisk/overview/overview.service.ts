import type { IOssConfig } from '~/config'
import { BadGatewayException, Inject, Injectable } from '@nestjs/common'
import dayjs from 'dayjs'

import * as qiniu from 'qiniu'
import { BusinessException } from '~/common/exceptions/biz.exception'
import { OssConfig } from '~/config'
import { ErrorEnum } from '~/constants/error-code.constant'
import { OSS_API } from '~/constants/oss.constant'

import { CountInfo, FlowInfo, HitInfo, OverviewSpaceInfo, SpaceInfo } from './overview.dto'

/** space / count 接口的返回：times 为 Unix 秒，与 datas 一一对应 */
interface TimeSeries {
  times: number[]
  datas: number[]
}

/** blob_io 接口按天返回的一个数据点，values 只包含 select 指定的字段 */
interface BlobIoPoint {
  time: string
  values: { flow?: number, hit?: number }
}

@Injectable()
export class NetDiskOverviewService {
  private mac: qiniu.auth.digest.Mac
  private readonly FORMAT = 'YYYYMMDDHHmmss'
  private readonly qiniuConfig: IOssConfig['qiniu']

  constructor(
    @Inject(OssConfig.KEY) private ossConfig: IOssConfig,
  ) {
    this.qiniuConfig = ossConfig.qiniu
    this.mac = new qiniu.auth.digest.Mac(
      this.qiniuConfig.accessKey,
      this.qiniuConfig.secretKey,
    )
  }

  /** 本月用量概览。数据来自七牛的统计接口，S3 协议没有对应能力 */
  async getMonthlyOverview(): Promise<OverviewSpaceInfo> {
    if (this.ossConfig.driver !== 'qiniu')
      throw new BusinessException(ErrorEnum.OSS_STATS_UNSUPPORTED)

    const date = this.getZeroHourAnd1Day(new Date())
    const [hit, flow, space, count] = await Promise.all([
      this.getHit(date),
      this.getFlow(date),
      this.getSpace(date),
      this.getCount(date),
    ])
    return {
      fileSize: count.datas[count.datas.length - 1],
      flowSize: flow.datas[flow.datas.length - 1],
      hitSize: hit.datas[hit.datas.length - 1],
      spaceSize: space.datas[space.datas.length - 1],
      flowTrend: flow,
      sizeTrend: space,
    }
  }

  /** 获取格式化后的起始和结束时间 */
  getStartAndEndDate(start: Date, end = new Date()) {
    return [
      dayjs(start).format(this.FORMAT),
      dayjs(end).format(this.FORMAT),
    ]
  }

  /**
   * 获取数据统计接口路径
   * @see: https://developer.qiniu.com/kodo/3906/statistic-interface
   */
  getStatisticUrl(type: string, queryParams = {}) {
    // blob_io 的参数名是字面量 $bucket。URLSearchParams 会把 $ 编成 %24，七牛不认，所以最后整段再解一次码。
    const bucketKey = type === 'blob_io'
      ? '$bucket'
      : 'bucket'
    const defaultParams = {
      [bucketKey]: this.qiniuConfig.bucket,
      g: 'day',
    }
    const searchParams = new URLSearchParams({
      ...defaultParams,
      ...queryParams,
    })
    return decodeURIComponent(`${OSS_API}/v6/${type}?${searchParams}`)
  }

  /** 获取统计数据 */
  async getStatisticData<T>(url: string): Promise<{ data: T }> {
    const accessToken = qiniu.util.generateAccessTokenV2(
      this.mac,
      url,
      'GET',
      'application/x-www-form-urlencoded',
    )
    const response = await fetch(url, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `${accessToken}`,
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok)
      throw new BadGatewayException(`七牛统计接口请求失败：${response.status}`)

    return { data: await response.json() as T }
  }

  /**
   * 获取当天零时
   */
  getZeroHourToDay(current: Date): Date {
    const year = dayjs(current).year()
    const month = dayjs(current).month()
    const date = dayjs(current).date()
    return new Date(year, month, date, 0)
  }

  /**
   * 获取当月1号零时
   */
  getZeroHourAnd1Day(current: Date): Date {
    const year = dayjs(current).year()
    const month = dayjs(current).month()
    return new Date(year, month, 1, 0)
  }

  /**
   * 该接口可以获取标准存储的当前存储量。可查询当天计量，统计延迟大概 5 分钟。
   * https://developer.qiniu.com/kodo/3908/statistic-space
   */
  async getSpace(beginDate: Date, endDate = new Date()): Promise<SpaceInfo> {
    const [begin, end] = this.getStartAndEndDate(beginDate, endDate)
    const url = this.getStatisticUrl('space', { begin, end })
    const { data } = await this.getStatisticData<TimeSeries>(url)
    return {
      datas: data.datas,
      times: data.times.map(time => dayjs.unix(time).date()),
    }
  }

  /**
   * 该接口可以获取标准存储的文件数量。可查询当天计量，统计延迟大概 5 分钟。
   * https://developer.qiniu.com/kodo/3914/count
   */
  async getCount(beginDate: Date, endDate = new Date()): Promise<CountInfo> {
    const [begin, end] = this.getStartAndEndDate(beginDate, endDate)
    const url = this.getStatisticUrl('count', { begin, end })
    const { data } = await this.getStatisticData<TimeSeries>(url)
    return {
      times: data.times.map(time => dayjs.unix(time).date()),
      datas: data.datas,
    }
  }

  /**
   * 外网流出流量统计
   * 该接口可以获取外网流出流量、CDN回源流量统计和 GET 请求次数。可查询当天计量，统计延迟大概 5 分钟。
   * https://developer.qiniu.com/kodo/3820/blob-io
   */
  async getFlow(beginDate: Date, endDate = new Date()): Promise<FlowInfo> {
    const [begin, end] = this.getStartAndEndDate(beginDate, endDate)
    const url = this.getStatisticUrl('blob_io', {
      begin,
      end,
      $ftype: 0,
      $src: 'origin',
      select: 'flow',
    })
    const { data } = await this.getStatisticData<BlobIoPoint[]>(url)
    return {
      times: data.map(point => dayjs(point.time).date()),
      datas: data.map(point => point.values.flow ?? 0),
    }
  }

  /**
   * GET 请求次数统计
   * 该接口可以获取外网流出流量、CDN回源流量统计和 GET 请求次数。可查询当天计量，统计延迟大概 5 分钟。
   * https://developer.qiniu.com/kodo/3820/blob-io
   */
  async getHit(beginDate: Date, endDate = new Date()): Promise<HitInfo> {
    const [begin, end] = this.getStartAndEndDate(beginDate, endDate)
    const url = this.getStatisticUrl('blob_io', {
      begin,
      end,
      $ftype: 0,
      $src: 'inner',
      select: 'hit',
    })
    const { data } = await this.getStatisticData<BlobIoPoint[]>(url)
    return {
      times: data.map(point => dayjs(point.time).date()),
      datas: data.map(point => point.values.hit ?? 0),
    }
  }
}
