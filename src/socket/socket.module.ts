import { Module, Provider } from '@nestjs/common'

import { AuthModule } from '../modules/auth/auth.module'

import { AdminEventsGateway } from './events/admin.gateway'
import { WebEventsGateway } from './events/web.gateway'

const providers: Provider[] = [AdminEventsGateway, WebEventsGateway]

@Module({
  imports: [AuthModule],
  providers,
  exports: [...providers],
})
export class SocketModule {}
