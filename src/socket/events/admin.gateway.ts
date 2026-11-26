import { GatewayMetadata, WebSocketGateway } from '@nestjs/websockets'

import { TokenService } from '~/modules/auth/services/token.service'

import { AuthGateway } from '../shared/auth.gateway'

@WebSocketGateway<GatewayMetadata>({ namespace: 'admin' })
export class AdminEventsGateway extends AuthGateway {
  constructor(tokenService: TokenService) {
    super(tokenService)
  }
}
