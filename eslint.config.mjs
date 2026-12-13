import antfu from '@antfu/eslint-config'

export default antfu({
  stylistic: {
    indent: 2,
    quotes: 'single',
  },
  typescript: true,
  ignores: ['public/**', 'deploy/**', 'logs/**'],
}, {
  rules: {
    // Nest 依赖注入读取 emitDecoratorMetadata 生成的运行时类型，改成 import type 会让注入失效
    'ts/consistent-type-imports': 'off',
    'node/prefer-global/process': 'off',
    'node/prefer-global/buffer': 'off',
    'regexp/no-super-linear-backtracking': 'off',
    'regexp/no-contradiction-with-assertion': 'off',
    'ts/no-unused-expressions': 'off',
  },
}, {
  files: ['src/**/*.ts'],
  ignores: ['src/migrations/**'],
  rules: {
    // ActiveRecord（XxxEntity.find()）绕过依赖注入，单测只能全局 mock，也让持久层无法替换
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'typeorm',
            importNames: ['BaseEntity'],
            message: '请通过 @InjectRepository 注入 Repository，不要继承 BaseEntity。',
          },
        ],
      },
    ],
  },
}, {
  files: ['src/**/*.controller.ts'],
  rules: {
    // Controller 只做协议适配，数据访问和跨模块编排放在 Service / 事件监听器里
    'no-restricted-imports': [
      'error',
      {
        paths: [
          { name: 'typeorm', message: 'Controller 不直接访问数据库，请调用 Service。' },
        ],
        patterns: [
          {
            group: ['@nestjs/typeorm'],
            message: 'Controller 不直接访问数据库，请调用 Service。',
          },
        ],
      },
    ],
  },
}, {
  files: ['src/**/*.entity.ts'],
  rules: {
    // 实体需要同时兼容 MySQL 和 PostgreSQL；前两项为 antfu 默认值，覆盖规则时需保留
    'no-restricted-syntax': [
      'error',
      'TSEnumDeclaration[const=true]',
      'TSExportAssignment',
      {
        selector: 'Property[key.name="type"] > Literal[value=/^(tinyint|mediumint|datetime|tinytext|mediumtext|longtext|year|double|enum|set)$/]',
        message: 'PostgreSQL 不支持该列类型：整数状态用 smallint，时间列省略 type（TypeORM 按驱动映射），长文本用 text。',
      },
    ],
  },
}, {
  files: ['scripts/**'],
  rules: {
    'no-console': 'off',
  },
})
