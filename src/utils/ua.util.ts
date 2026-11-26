import Bowser from 'bowser'

export interface UserAgentInfo {
  os: string
  browser: string
}

function join(...parts: Array<string | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/** 解析 User-Agent 为便于展示的系统与浏览器名称 */
export function parseUserAgent(ua?: string | null): UserAgentInfo {
  if (!ua)
    return { os: '', browser: '' }

  const { os, browser } = Bowser.parse(ua)
  return {
    os: join(os.name, os.versionName ?? os.version),
    browser: join(browser.name, browser.version),
  }
}
