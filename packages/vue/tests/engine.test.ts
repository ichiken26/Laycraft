import { describe, expect, it, vi } from 'vitest'
import { createMemoryDriver, useLaycraft } from '../src'
import type { DriverInit, ObjectInput } from '../src'

const object = (id = 'a', x = 10, y = 20): ObjectInput<{ label: string }> => ({
  id,
  x,
  y,
  width: 40,
  height: 30,
  data: { label: id },
})
const create = () => useLaycraft({ driver: createMemoryDriver, objects: [object(), object('b', 200, 80)] })

describe('geometry and model bridge', () => {
  it('updates only changed geometry; payload identity is not passed to the driver', async () => {
    let input: DriverInit | undefined
    const e = useLaycraft({
      objects: [object()],
      driver: (init) => {
        input = init
        return createMemoryDriver(init)
      },
    })
    expect(e.ready.value).toBe(false)
    await e.initialize()
    expect(input?.objects[0]).not.toHaveProperty('data')
    const data = e.getObject('a')!.data
    e.moveTo('a', { x: 60, y: 70 })
    expect(e.getObject('a')).toMatchObject({ x: 60, y: 70 })
    expect(e.getObject('a')!.data).toBe(data)
    expect(e.lastChange.value?.upserted).toHaveLength(1)
    expect(e.lastChange.value?.upserted[0]).not.toHaveProperty('data')
  })
  it('adds, duplicates, deletes and restores content by ID', () => {
    const e = create()
    const id = e.duplicate('a')
    expect(e.getObject(id)?.data).toEqual({ label: 'a' })
    e.remove(id)
    expect(e.getObject(id)).toBeUndefined()
    e.undo()
    expect(e.getObject(id)?.data).toEqual({ label: 'a' })
    e.redo()
    expect(e.getObject(id)).toBeUndefined()
    expect(() => e.add(object(id))).toThrow('already used')
    e.clearHistory()
    e.add(object(id))
    expect(e.getObject(id)?.data).toEqual({ label: id })
  })
  it('supports relative updates in one atomic history entry', () => {
    const e = create()
    e.batch(() => {
      e.translate('a', { x: 5, y: 5 })
      e.translate('a', { x: 10, y: 10 })
      e.rotateBy('a', 15)
      e.rotateBy('a', 15)
    })
    expect(e.getObject('a')).toMatchObject({ x: 25, y: 35, rotation: 30 })
    e.undo()
    expect(e.getObject('a')).toMatchObject({ x: 10, y: 20, rotation: 0 })
    expect(e.canUndo.value).toBe(false)
    e.redo()
    expect(e.getObject('a')).toMatchObject({ x: 25, y: 35, rotation: 30 })
  })
  it('rolls back a failing batch, including pending content', () => {
    const e = create()
    expect(() =>
      e.batch(() => {
        e.add(object('c'))
        e.updateObject('a', { width: -1 })
      }),
    ).toThrow()
    expect(e.getObject('c')).toBeUndefined()
    expect(e.canUndo.value).toBe(false)
    expect(() => e.add(object('c'))).not.toThrow()
  })
  it('does not record animation updates', () => {
    const e = create()
    e.moveTo('a', { x: 50, y: 50 }, { recordHistory: false })
    expect(e.canUndo.value).toBe(false)
    expect(e.getObject('a')?.x).toBe(50)
  })
  it('handles fixed centered world bounds including rotation', () => {
    const e = useLaycraft({
      driver: createMemoryDriver,
      objects: [object()],
      world: { mode: 'fixed', width: 100, height: 100, origin: 'center' },
    })
    e.rotateTo('a', 45)
    e.moveTo('a', { x: 999, y: 999 })
    const g = e.getObject('a')!
    const radius = ((g.width + g.height) / 2) * Math.SQRT1_2
    expect(g.x + g.width / 2 + radius).toBeCloseTo(50)
    expect(g.y + g.height / 2 + radius).toBeCloseTo(50)
    expect(() => e.world.resize(20, 20)).toThrow('does not fit')
    expect(e.getObject('a')).toEqual(g)
    expect(e.world.state.value).toMatchObject({ width: 100, height: 100 })
  })
  it('supports snapping and rotated hit testing', () => {
    const e = useLaycraft({
      driver: createMemoryDriver,
      objects: [object()],
      world: { mode: 'infinite', grid: { enabled: true, size: 16, snap: true } },
    })
    e.moveTo('a', { x: 45, y: 50 })
    expect(e.getObject('a')).toMatchObject({ x: 48, y: 48 })
    e.rotateTo('a', 45)
    expect(e.hitTest({ x: 68, y: 63 })).toBe('a')
    expect(e.hitTest({ x: 49, y: 49 })).toBeUndefined()
  })
  it('uses consistent layer ordering, visibility and lock state', () => {
    const e = useLaycraft({ driver: createMemoryDriver, objects: [object(), object('b')] })
    expect(e.hitTest({ x: 20, y: 30 })).toBe('b')
    e.bringToFront('a')
    expect(e.hitTest({ x: 20, y: 30 })).toBe('a')
    e.hide('a')
    expect(e.hitTest({ x: 20, y: 30 })).toBe('b')
    e.lock('b')
    expect(() => e.moveTo('b', { x: 123, y: 456 })).toThrow('Locked')
    e.select('b')
    expect(e.selectedIds.value).toEqual([])
    e.beginTransform({ id: 'b', kind: 'move', point: { x: 20, y: 30 } })
    e.updateTransform({ x: 40, y: 50 })
    e.endTransform()
    expect(e.getObject('b')).toMatchObject({ x: 10, y: 20, locked: true })
  })
  it('selects rectangles, groups, aligns and distributes', () => {
    const e = useLaycraft({ driver: createMemoryDriver, objects: [object(), object('b', 110, 70), object('c', 240, 100)] })
    e.selectRect({ x: 0, y: 0, width: 60, height: 60 })
    expect(e.selectedIds.value).toEqual(['a'])
    const group = e.group(['a', 'b'])
    e.select('a')
    expect(e.selectedIds.value).toEqual(['a', 'b'])
    e.ungroup(group)
    e.selectAll()
    e.align('top')
    expect(e.objects.value.every((o) => o.y === 20)).toBe(true)
    e.distribute('horizontal')
    expect(e.getObject('b')!.x).toBe(125)
  })
  it('keeps a transform as one undoable operation and cancels changes', () => {
    const e = create()
    e.select('a')
    e.beginTransform({ kind: 'move', id: 'a', point: { x: 10, y: 20 } })
    e.updateTransform({ x: 20, y: 30 })
    e.updateTransform({ x: 30, y: 60 })
    expect(e.getObject('a')).toMatchObject({ x: 30, y: 60 })
    expect(e.canUndo.value).toBe(false)
    e.endTransform()
    expect(e.canUndo.value).toBe(true)
    e.undo()
    expect(e.getObject('a')).toMatchObject({ x: 10, y: 20 })
    e.beginTransform({ kind: 'move', id: 'a', point: { x: 10, y: 20 } })
    e.updateTransform({ x: 99, y: 99 })
    e.endTransform(true)
    expect(e.getObject('a')).toMatchObject({ x: 10, y: 20 })
  })
  it('resizes using the opposite corner as anchor and preserves aspect', () => {
    const e = create()
    e.beginTransform({ kind: 'resize', id: 'a', direction: 'se', point: { x: 50, y: 50 } })
    e.updateTransform({ x: 90, y: 80 }, { preserveAspectRatio: true })
    e.endTransform()
    expect(e.getObject('a')).toMatchObject({ x: 10, y: 20, width: 80, height: 60 })
  })
  it('fits a world and zooms around a stable screen anchor', () => {
    const e = useLaycraft({
      driver: createMemoryDriver,
      world: { mode: 'fixed', width: 200, height: 100 },
      viewport: { width: 400, height: 200 },
    })
    e.viewport.fit(0)
    expect(e.viewport.state.value.zoom).toBe(2)
    const anchor = { x: 80, y: 60 }
    const world = e.viewport.screenToWorld(anchor)
    e.viewport.setZoom(3, anchor)
    expect(e.viewport.worldToScreen(world)).toEqual(anchor)
    expect(e.viewport.screenToWorld(e.viewport.worldToScreen({ x: 12, y: 57 }))).toEqual({
      x: 12,
      y: 57,
    })
    expect(e.canUndo.value).toBe(false)
  })
  it('round-trips a JSON scene and rejects duplicate or invalid content atomically', () => {
    const e = create()
    e.moveTo('a', { x: 44, y: 55 })
    const json = e.exportJSON()
    const other = useLaycraft<{ label: string }>({ driver: createMemoryDriver })
    other.importJSON(json)
    expect(JSON.parse(other.exportJSON())).toEqual(JSON.parse(json))
    expect(other.canUndo.value).toBe(false)
    expect(() => other.importJSON('{"version":2}')).toThrow()
    expect(() => other.replaceObjects([object(), object()])).toThrow()
    expect(other.getObject('a')).toMatchObject({ x: 44, y: 55 })
  })
  it('exposes async initialization errors and disposes a late driver', async () => {
    const failure = useLaycraft({
      driver: async () => {
        throw Error('init failed')
      },
    })
    await expect(failure.initialize()).rejects.toThrow('init failed')
    expect(failure.error.value).toBeInstanceOf(Error)
    const dispose = vi.fn()
    let resolve!: (driver: ReturnType<typeof createMemoryDriver>) => void
    let init!: DriverInit
    const e = useLaycraft({
      driver: (i) => {
        init = i
        return new Promise((r) => {
          resolve = r
        })
      },
    })
    const start = e.initialize()
    await Promise.resolve()
    e.dispose()
    resolve({ ...createMemoryDriver(init), dispose })
    await start
    expect(dispose).toHaveBeenCalledOnce()
    expect(e.ready.value).toBe(false)
  })
})

it('uses descending layer order, preserves unchanged records, and migrates v1 scenes', () => {
  const e = useLaycraft({ driver: createMemoryDriver, objects: [
    { ...object('a'), zIndex: 200 }, { ...object('b'), zIndex: 100 }, { ...object('c'), zIndex: -100 },
  ] })
  expect(e.renderOrder.value).toEqual(['a', 'b', 'c'])
  const c = e.getObject('c')
  e.moveTo('a', { x: 12, y: 25 })
  expect(e.getObject('c')).toBe(c)
  e.bringForward('b')
  expect(e.getObject('b')?.zIndex).toBe(0)
  e.sendBackward('b')
  expect(e.getObject('b')?.zIndex).toBe(1)
  const doc = JSON.parse(e.exportJSON())
  e.importJSON(JSON.stringify({ ...doc, version: 1 }))
  expect(e.renderOrder.value).toEqual(['c', 'b', 'a'])
  expect(JSON.parse(e.exportJSON()).version).toBe(2)
})
