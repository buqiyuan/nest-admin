/**
 * 仅供公开演示站使用：每天凌晨 4:30（Asia/Shanghai）回滚并重新执行迁移，恢复初始数据。
 * 运行：node scripts/resetScheduler.ts
 */
import { execFile } from 'node:child_process'

import { CronExpressionParser } from 'cron-parser'

const CRON = '30 4 * * *'
const TZ = 'Asia/Shanghai'

function resetDatabase() {
  execFile('pnpm', ['migration:revert'], { shell: true }, (revertError) => {
    if (revertError) {
      console.error('回滚迁移失败', revertError)
      return
    }
    execFile('pnpm', ['migration:run'], { shell: true }, (runError) => {
      if (runError)
        console.error('执行迁移失败', runError)
      else
        console.log('演示数据已重置', new Date().toISOString())
    })
  })
}

function scheduleNext() {
  const next = CronExpressionParser.parse(CRON, { tz: TZ }).next().toDate()
  setTimeout(() => {
    resetDatabase()
    scheduleNext()
  }, next.getTime() - Date.now())
  console.log('下次重置时间', next.toISOString())
}

scheduleNext()
