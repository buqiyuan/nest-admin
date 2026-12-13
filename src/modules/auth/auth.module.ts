import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'

import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import { TypeOrmModule } from '@nestjs/typeorm'

import { ConfigKeyPaths, ISecurityConfig } from '~/config'

import { LogModule } from '../system/log/log.module'
import { MenuModule } from '../system/menu/menu.module'
import { RoleModule } from '../system/role/role.module'
import { UserModule } from '../user/user.module'

import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { AccountController } from './controllers/account.controller'
import { CaptchaController } from './controllers/captcha.controller'
import { EmailController } from './controllers/email.controller'
import { AccessTokenEntity } from './entities/access-token.entity'
import { RefreshTokenEntity } from './entities/refresh-token.entity'
import { CaptchaService } from './services/captcha.service'
import { TOKEN_CLEANUP_QUEUE, TokenCleanupProcessor } from './services/token-cleanup.processor'
import { TokenService } from './services/token.service'

const controllers = [
  AuthController,
  AccountController,
  CaptchaController,
  EmailController,
]
const providers = [AuthService, TokenService, CaptchaService]

@Module({
  imports: [
    TypeOrmModule.forFeature([AccessTokenEntity, RefreshTokenEntity]),
    BullModule.registerQueue({ name: TOKEN_CLEANUP_QUEUE }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => {
        const { jwtSecret, jwtExpire } = configService.get<ISecurityConfig>('security')

        return {
          secret: jwtSecret,
          signOptions: { expiresIn: jwtExpire },
          // 固定算法，拒绝 alg 被篡改（如 none）的令牌
          verifyOptions: {
            algorithms: ['HS256'],
          },
        }
      },
      inject: [ConfigService],
    }),
    UserModule,
    RoleModule,
    MenuModule,
    LogModule,
  ],
  controllers: [...controllers],
  providers: [...providers, TokenCleanupProcessor],
  exports: [TypeOrmModule, JwtModule, ...providers],
})
export class AuthModule {}
