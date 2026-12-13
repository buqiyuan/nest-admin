import { describe, expect, it, vi } from 'vitest'

import { AuditSubscriber } from './audit.subscriber'

function createSubscriber(userId: number | undefined, active = true) {
  const dataSource = { subscribers: [] as unknown[] }
  const cls = {
    isActive: () => active,
    get: vi.fn(() => userId),
  }
  const subscriber = new AuditSubscriber(dataSource as any, cls as any)
  return { subscriber, dataSource }
}

/** 只关心 findColumnWithPropertyName：audited 为 false 时模拟没有审计字段的实体 */
function metadata(audited = true) {
  return {
    findColumnWithPropertyName: (name: string) => audited && ['createBy', 'updateBy'].includes(name)
      ? {}
      : undefined,
  }
}

describe('auditSubscriber', () => {
  it('registers itself on the data source', () => {
    const { subscriber, dataSource } = createSubscriber(1)
    expect(dataSource.subscribers).toEqual([subscriber])
  })

  it('stamps creator and updater on insert', () => {
    const { subscriber } = createSubscriber(5)
    const entity: Record<string, unknown> = { name: 'dept' }

    subscriber.beforeInsert({
      entity,
      metadata: metadata(),
    } as any)

    expect(entity).toMatchObject({ createBy: 5, updateBy: 5 })
  })

  it('keeps an explicitly provided creator', () => {
    const { subscriber } = createSubscriber(5)
    const entity: Record<string, unknown> = { createBy: 1 }

    subscriber.beforeInsert({
      entity,
      metadata: metadata(),
    } as any)

    expect(entity.createBy).toBe(1)
  })

  it('overwrites the updater on update', () => {
    const { subscriber } = createSubscriber(5)
    const entity: Record<string, unknown> = { updateBy: 1 }

    subscriber.beforeUpdate({
      entity,
      metadata: metadata(),
    } as any)

    expect(entity.updateBy).toBe(5)
    expect(entity).not.toHaveProperty('createBy')
  })

  it('leaves entities without audit columns untouched', () => {
    const { subscriber } = createSubscriber(5)
    const entity: Record<string, unknown> = {}

    subscriber.beforeInsert({
      entity,
      metadata: metadata(false),
    } as any)

    expect(entity).toEqual({})
  })

  it.each([
    [
      'anonymous request',
      5,
      undefined,
      true,
    ],
    [
      'no request context (queue job, cron)',
      5,
      5,
      false,
    ],
  ])('does nothing for %s', (_case, _ignored, userId, active) => {
    const { subscriber } = createSubscriber(userId, active)
    const entity: Record<string, unknown> = {}

    subscriber.beforeInsert({
      entity,
      metadata: metadata(),
    } as any)

    expect(entity).toEqual({})
  })
})
