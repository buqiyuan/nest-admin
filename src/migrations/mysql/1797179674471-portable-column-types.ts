import { MigrationInterface, QueryRunner } from 'typeorm'

/** [表名, 列名, 是否可空, 默认值] */
const COLUMNS: [string, string, boolean, number][] = [
  ['sys_menu', 'type', false, 0],
  ['sys_menu', 'ext_open_mode', false, 1],
  ['sys_menu', 'keep_alive', false, 1],
  ['sys_menu', 'show', false, 1],
  ['sys_menu', 'status', false, 1],
  ['sys_role', 'status', true, 1],
  ['sys_user', 'status', true, 1],
  ['sys_dict_type', 'status', false, 1],
  ['sys_dict_item', 'status', false, 1],
  ['sys_task', 'type', false, 0],
  ['sys_task', 'status', false, 1],
  ['sys_task_log', 'status', false, 0],
]

/**
 * PostgreSQL 没有 tinyint，实体统一改成 smallint。
 * 只能用 MODIFY 原地改类型：migration:generate 生成的是先 DROP 再 ADD，会把已有的状态、类型值全部重置成默认值。
 */
export class PortableColumnTypes1797179674471 implements MigrationInterface {
  name = 'PortableColumnTypes1797179674471'

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column, nullable, defaultValue] of COLUMNS)
      await queryRunner.query(`ALTER TABLE \`${table}\` MODIFY \`${column}\` smallint ${nullable ? 'NULL' : 'NOT NULL'} DEFAULT '${defaultValue}'`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column, nullable, defaultValue] of COLUMNS)
      await queryRunner.query(`ALTER TABLE \`${table}\` MODIFY \`${column}\` tinyint ${nullable ? 'NULL' : 'NOT NULL'} DEFAULT '${defaultValue}'`)
  }
}
