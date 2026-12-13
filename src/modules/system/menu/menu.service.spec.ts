import { describe, expect, it, vi } from 'vitest'

import { BusinessException } from '~/common/exceptions/biz.exception'

import { MenuChangedEvent, MenuDeletedEvent, MenuEvents } from './menu.events'
import { MenuService } from './menu.service'

function createService() {
  const menuRepository = {
    save: vi.fn(async (menu: object) => ({ ...menu, id: 42 })),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    exists: vi.fn().mockResolvedValue(false),
    findOneBy: vi.fn().mockResolvedValue({ id: 1, type: 0 }),
    findOneByOrFail: vi.fn().mockResolvedValue({ id: 3, type: 1 }),
    findBy: vi.fn(async ({ parentId }: { parentId: number }) => parentId === 5
      ? [
          { id: 6, type: 1 },
        ]
      : parentId === 6
        ? [
            { id: 7, type: 2 },
          ]
        : []),
  }
  const eventEmitter = {
    emitAsync: vi.fn().mockResolvedValue([]),
  }
  const service = new MenuService({} as any, menuRepository as any, {} as any, {} as any, eventEmitter as any)
  return { service, menuRepository, eventEmitter }
}

describe('menuService writes', () => {
  it('stores a missing parent as null and emits after saving', async () => {
    const { service, menuRepository, eventEmitter } = createService()

    await service.create({ type: 0, name: 'dir', parentId: 0 } as any)

    expect(menuRepository.save).toHaveBeenCalledWith(expect.objectContaining({ parentId: null }))
    expect(eventEmitter.emitAsync).toHaveBeenCalledWith(MenuEvents.CHANGED, new MenuChangedEvent(42, 0))
    expect(menuRepository.save.mock.invocationCallOrder[0]).toBeLessThan(eventEmitter.emitAsync.mock.invocationCallOrder[0])
  })

  it('rejects a permission node without a parent before writing', async () => {
    const { service, menuRepository, eventEmitter } = createService()

    await expect(service.create({ type: 2, name: 'perm' } as any)).rejects.toThrow()

    expect(menuRepository.save).not.toHaveBeenCalled()
    expect(eventEmitter.emitAsync).not.toHaveBeenCalled()
  })

  it('maps parentId -1 to the root on update', async () => {
    const { service, menuRepository } = createService()

    await service.update(3, { type: 0, name: 'dir', parentId: -1 } as any)

    expect(menuRepository.update).toHaveBeenCalledWith(3, expect.objectContaining({ parentId: null }))
  })

  it('emits the stored type when a partial update omits it', async () => {
    const { service, eventEmitter } = createService()

    await service.update(3, { name: 'renamed' } as any)

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith(MenuEvents.CHANGED, new MenuChangedEvent(3, 1))
  })

  it('deletes the node together with all descendants', async () => {
    const { service, menuRepository, eventEmitter } = createService()

    await service.delete(5)

    expect(menuRepository.delete).toHaveBeenCalledWith([5, 7, 6])
    expect(eventEmitter.emitAsync).toHaveBeenCalledWith(MenuEvents.DELETED, new MenuDeletedEvent([5, 7, 6]))
  })

  it('refuses to delete a menu that is still granted to a role', async () => {
    const { service, menuRepository, eventEmitter } = createService()
    menuRepository.exists.mockResolvedValue(true)

    await expect(service.delete(5)).rejects.toThrow(BusinessException)

    expect(menuRepository.delete).not.toHaveBeenCalled()
    expect(eventEmitter.emitAsync).not.toHaveBeenCalled()
  })
})
