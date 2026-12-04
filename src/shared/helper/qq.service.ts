import { Injectable } from '@nestjs/common'

@Injectable()
export class QQService {
  getAvatar(qq: string | number) {
    return `https://thirdqq.qlogo.cn/g?b=qq&s=100&nk=${encodeURIComponent(String(qq))}`
  }
}
