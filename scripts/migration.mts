/**
 * 按 DB_TYPE 把迁移文件放进 src/migrations/<type>/，避免对着 MySQL 生成的迁移混进 PostgreSQL 的历史。
 * 用法：pnpm migration:create <name>、pnpm migration:generate <name>
 * 其余参数原样转给 TypeORM，例如 `pnpm migration:generate drift --check` 只检查实体与数据库是否一致（CI 使用）
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const SUPPORTED_TYPES = ['mysql', 'postgres']

const [command, name, ...extraArgs] = process.argv.slice(2)
if (!['create', 'generate'].includes(command) || !name) {
  console.error('用法：pnpm migration:create <name> 或 pnpm migration:generate <name>')
  process.exit(1)
}

// 与 src/config/data-source.ts 的加载顺序一致
for (const file of ['.env.local', `.env.${process.env.NODE_ENV ?? 'development'}`, '.env']) {
  if (existsSync(file))
    process.loadEnvFile(file)
}

const type = process.env.DB_TYPE?.trim().toLowerCase() || 'mysql'
if (!SUPPORTED_TYPES.includes(type)) {
  console.error(`不支持的 DB_TYPE：${type}，可选值：${SUPPORTED_TYPES.join(' / ')}`)
  process.exit(1)
}

const target = `src/migrations/${type}/${name}`
const args = command === 'create'
  ? ['migration:create', target]
  : [
      '-d',
      'dist/config/data-source.js',
      'migration:generate',
      target,
    ]

// 直接用 node 跑 CLI，不经过 shell，Windows 下也不用处理 .cmd
try {
  execFileSync(process.execPath, [
    'node_modules/typeorm/cli.js',
    ...args,
    ...extraArgs,
  ], { stdio: 'inherit' })
}
catch (error) {
  // TypeORM 已把原因打印到终端，这里只透传退出码（--check 发现偏差时为 1），不再追加 Node 堆栈
  process.exit((error as { status?: number }).status ?? 1)
}
