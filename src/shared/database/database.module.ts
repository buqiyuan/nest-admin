import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { ConfigKeyPaths, IDatabaseConfig } from '~/config'

import { EntityExistConstraint } from './constraints/entity-exist.constraint'
import { UniqueConstraint } from './constraints/unique.constraint'
import { TypeORMLogger } from './typeorm-logger'

const providers = [EntityExistConstraint, UniqueConstraint]

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ConfigKeyPaths>) => {
        const options = configService.get<IDatabaseConfig>('database')
        return {
          ...options,
          autoLoadEntities: true,
          logger: new TypeORMLogger(options.logging),
        }
      },
    }),
  ],
  providers,
  exports: providers,
})
export class DatabaseModule {}
