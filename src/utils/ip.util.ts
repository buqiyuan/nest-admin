import type { IncomingMessage } from 'node:http'
import { isIPv4 } from 'node:net'

/** IPv4-mapped IPv6 地址（::ffff:127.0.0.1）还原成 IPv4 */
function normalizeIp(ip: string) {
  return ip.startsWith('::ffff:')
    ? ip.slice(7)
    : ip
}

/** 判断是否为本机或内网地址 */
function isLAN(ip: string) {
  if (ip === 'localhost' || ip === '::1')
    return true
  if (!isIPv4(ip))
    return false

  const [a, b] = ip.split('.').map(Number)
  return a === 127
    || a === 10
    || (a === 192 && b === 168)
    || (a === 172 && b >= 16 && b <= 31)
}

/**
 * 获取客户端 IP。HTTP 请求由 NodeAdapter（trustProxy）解析 X-Forwarded-For 得到 req.ip；
 * 其它来源（如 socket.io 握手请求）按代理头 → socket 地址的顺序兜底。
 */
export function getIp(request: IncomingMessage & { ip?: string }): string | undefined {
  const forwarded = request.headers['x-forwarded-for']
  const realIp = request.headers['x-real-ip']
  const ip = request.ip
    ?? (Array.isArray(forwarded)
      ? forwarded[0]
      : forwarded)?.split(',')[0]?.trim()
    ?? (Array.isArray(realIp)
      ? realIp[0]
      : realIp)
    ?? request.socket?.remoteAddress

  return ip
    ? normalizeIp(ip)
    : undefined
}

/** 根据 IP 查询归属地（第三方接口，失败时返回固定文案，不影响主流程） */
export async function getIpAddress(ip: string): Promise<string> {
  if (isLAN(normalizeIp(ip)))
    return '内网IP'
  try {
    const response = await fetch(`https://whois.pconline.com.cn/ipJson.jsp?ip=${encodeURIComponent(ip)}&json=true`, {
      signal: AbortSignal.timeout(3000),
    })
    // 该接口返回 GBK 编码
    const text = new TextDecoder('gbk').decode(await response.arrayBuffer())
    const data = JSON.parse(text) as { addr: string }
    // 形如「广东省深圳市 电信」，只取地区部分
    return data.addr.trim().split(' ')[0]
  }
  catch {
    return '第三方接口请求失败'
  }
}
