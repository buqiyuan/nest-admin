import { existsSync } from 'node:fs'

import { DataSource, DataSourceOptions } from 'typeorm'

import { buildDataSourceOptions } from './database.config'

/**
 * 仅供 TypeORM CLI（migration:run / generate / revert）使用，应用本身由 ConfigModule 加载环境变量。
 * 加载顺序与 ConfigModule 一致：已存在的变量不会被后加载的文件覆盖。
 */
for (const file of ['.env.local', `.env.${process.env.NODE_ENV ?? 'development'}`, '.env']) {
  if (existsSync(file))
    process.loadEnvFile(file)
}

const options = buildDataSourceOptions()

export default new DataSource({
  ...options,
  // MySQL 的初始化迁移会执行整份 SQL 脚本（含 SET FOREIGN_KEY_CHECKS 等多条语句）；pg 驱动本身支持多语句
  ...(options.type === 'mysql'
    ? { multipleStatements: true }
    : {}),
} as DataSourceOptions)
