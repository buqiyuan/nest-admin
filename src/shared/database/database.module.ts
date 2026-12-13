import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { ConfigKeyPaths, IDatabaseConfig } from '~/config'

import { AuditSubscriber } from './audit.subscriber'
import { TypeORMLogger } from './typeorm-logger'

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ConfigKeyPaths, true>) => {
        const options = configService.get<IDatabaseConfig>('database')
        return {
          ...options,
          autoLoadEntities: true,
          logger: new TypeORMLogger(options.logging ?? false),
        }
      },
    }),
  ],
  providers: [AuditSubscriber],
})
export class DatabaseModule {}
