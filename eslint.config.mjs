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
  files: ['scripts/**'],
  rules: {
    'no-console': 'off',
  },
})
