import '@nestjs/platform-node/adapters/node-request.js'

// 必须扩充声明 NodeRequest 的原始模块，对 '@nestjs/platform-node' 的再导出做合并不会生效
declare module '@nestjs/platform-node/adapters/node-request.js' {
  interface NodeRequest {
    /** JwtAuthGuard 校验通过后写入的登录用户 */
    user?: IAuthUser
    /** 本次请求携带的访问令牌 */
    accessToken?: string
  }
}

declare module 'nestjs-cls' {
  interface ClsStore {
    /** 当前请求操作的 ID */
    operateId: number
  }
}
