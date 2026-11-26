import { NodeAdapter } from '@nestjs/platform-node'
import qs from 'qs'

export function createNodeAdapter() {
  const adapter = new NodeAdapter({
    // 部署在 Nginx / 负载均衡之后，req.ip 需要从 X-Forwarded-For 解析真实客户端地址
    trustProxy: true,
    // 前端会传 ids[]=1&ids[]=2、a[b]=1 这类嵌套参数，默认的 fast-querystring 只解析扁平键
    querystringParser: str => qs.parse(str),
  })

  // 在路由匹配前直接拦掉扫描器和浏览器的无用请求，避免进入守卫、记录 404 日志
  adapter.setOnRequestHook((req, res, done) => {
    const path = req.path
    if (path.endsWith('.php')) {
      res.statusCode = 418
      res.end()
      return
    }
    if (path.endsWith('/favicon.ico') || path.endsWith('/manifest.json')) {
      res.statusCode = 204
      res.end()
      return
    }
    done()
  })

  return adapter
}
