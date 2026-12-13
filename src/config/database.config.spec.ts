import { describe, expect, it } from 'vitest'

import { buildDataSourceOptions } from './database.config'

describe('buildDataSourceOptions', () => {
  it('defaults to mysql so existing deployments keep working without DB_TYPE', () => {
    expect(buildDataSourceOptions({})).toMatchObject({
      type: 'mysql',
      port: 3306,
      username: 'root',
      migrations: ['dist/migrations/mysql/*.js'],
    })
  })

  it('switches port, username and migration history for postgres', () => {
    const options = buildDataSourceOptions({ DB_TYPE: 'postgres' })
    expect(options).toMatchObject({
      type: 'postgres',
      port: 5432,
      username: 'postgres',
      migrations: ['dist/migrations/postgres/*.js'],
      // gen_random_uuid() 是 PostgreSQL 13+ 内置函数，不需要超级用户安装 uuid-ossp
      uuidExtension: 'pgcrypto',
    })
  })

  it('keeps explicit port and username', () => {
    expect(buildDataSourceOptions({ DB_TYPE: ' Postgres ', DB_PORT: '15432', DB_USERNAME: 'app' })).toMatchObject({
      type: 'postgres',
      port: 15432,
      username: 'app',
    })
  })

  it('treats a blank DB_TYPE as unset', () => {
    expect(buildDataSourceOptions({ DB_TYPE: '' }).type).toBe('mysql')
  })

  it('rejects an unsupported driver at startup', () => {
    expect(() => buildDataSourceOptions({ DB_TYPE: 'sqlite' })).toThrow(/DB_TYPE/)
  })

  it('keeps mysql2 public key retrieval off unless explicitly enabled', () => {
    expect(buildDataSourceOptions({})).not.toHaveProperty('extra')
    expect(buildDataSourceOptions({ DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true' })).toMatchObject({
      extra: { allowPublicKeyRetrieval: true },
    })
    expect(buildDataSourceOptions({ DB_TYPE: 'postgres', DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true' })).not.toHaveProperty('extra')
  })

  it('never synchronizes the schema in production', () => {
    expect(buildDataSourceOptions({ DB_SYNCHRONIZE: 'true', NODE_ENV: 'production' }).synchronize).toBe(false)
    expect(buildDataSourceOptions({ DB_SYNCHRONIZE: 'true', NODE_ENV: 'development' }).synchronize).toBe(true)
  })
})
