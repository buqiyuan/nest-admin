import { MigrationInterface, QueryRunner } from 'typeorm'

import { INITIAL_DATA } from './seed/initial-data'

export class InitData1797179746396 implements MigrationInterface {
  name = 'InitData1797179746396'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 数据的键是列名，不能走 QueryBuilder：into(表名) 会匹配到实体，再按属性名（parentId、createdAt）取值，id 和外键全被丢掉
    for (const [table, rows] of Object.entries(INITIAL_DATA)) {
      if (!rows.length)
        continue
      const columns = Object.keys(rows[0])
      const params: unknown[] = []
      const values = rows.map(row => `(${columns.map((column) => {
        params.push(row[column])
        return `$${params.length}`
      }).join(', ')})`)
      await queryRunner.query(
        `INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(', ')}) VALUES ${values.join(', ')}`,
        params,
      )
    }

    // 数据里显式写了 id，序列不会跟着走；不推到最大值的话，下一次新增会主键冲突
    for (const [table, rows] of Object.entries(INITIAL_DATA)) {
      if (rows.length && 'id' in rows[0])
        await queryRunner.query(`SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), (SELECT MAX("id") FROM "${table}"))`)
    }
  }

  /** 演示站每天 revert + run 重置数据，这里清空全部业务表并重置序列 */
  public async down(queryRunner: QueryRunner): Promise<void> {
    const tables = [
      ...Object.keys(INITIAL_DATA),
      'user_access_tokens',
      'user_refresh_tokens',
      'sys_login_log',
      'sys_captcha_log',
      'sys_task_log',
      'todo',
      'tool_storage',
    ]
    await queryRunner.query(`TRUNCATE ${tables.map(t => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`)
  }
}
