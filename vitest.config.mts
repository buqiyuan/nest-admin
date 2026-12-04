import { defineConfig } from 'vitest/config'

export default defineConfig({
  // 复用 tsconfig.json 里的 ~/* 路径别名
  resolve: { tsconfigPaths: true },
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    environment: 'node',
  },
})
