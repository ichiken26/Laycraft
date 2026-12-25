import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createWasmDriverFactory, useLaycraft } from '../src'
import type { DriverInit, ObjectInput } from '../src'
import { normalizeViewport, normalizeWorld, toGeometry } from '@ko-kage/laycraft-core'

const bytes = Uint8Array.from(readFileSync(resolve(import.meta.dirname, '../../core/src/generated/laycraft_wasm_bg.wasm'))).buffer
const factory = createWasmDriverFactory(bytes)
const object = (id = 'a', x = 10, y = 20): ObjectInput<{ label: string }> => ({
  id, x, y, width: 40, height: 30, data: { label: id },
})
const input = (objects = [object(), object('b', 200, 80)]): DriverInit => ({
  world: normalizeWorld({ mode: 'infinite' }),
  viewport: normalizeViewport({ width: 400, height: 200 }),
  objects: objects.map(toGeometry),
})
const create = async (objects = [object(), object('b', 200, 80)]) => {
  const engine = useLaycraft({ objects, driver: factory })
  expect(engine.ready.value).toBe(false)
  await engine.initialize()
  expect(engine.ready.value).toBe(true)
  return engine
}

describe('actual Rust/Wasm driver', () => {
  it('initializes independently and disposes native resources', async () => {
    const [a, b] = await Promise.all([factory(input()), factory(input())])
    expect(a.snapshot().objects).toHaveLength(2)
    expect(a.hitTest({ x: 12, y: 22 })).toBe('a')
    expect(a.hitTest({ x: 999, y: 999 })).toBeUndefined()
    const change = a.dispatch({ type: 'update', id: 'a', patch: { x: 80 } })
    expect(change.upserted).toHaveLength(1)
    expect(change.renderOrder).toEqual(['a', 'b'])
    expect(change.upserted[0]).not.toHaveProperty('data')
    expect(b.snapshot().objects[0]?.x).toBe(10)
    a.dispose?.()
    a.dispose?.()
    expect(() => a.snapshot()).toThrow('disposed')
    expect(b.snapshot().objects[0]?.x).toBe(10)
    b.dispose?.()
  })
  it('moves, resizes, rotates, orders, hides and exports opaque content', async () => {
    const e = await create([object(), object('b')])
    const payload = e.getObject('a')!.data
    expect(e.hitTest({ x: 30, y: 30 })).toBe('b')
    e.bringToFront('a')
    expect(e.hitTest({ x: 30, y: 30 })).toBe('a')
    e.moveTo('a', { x: 60, y: 70 })
    e.resize('a', { width: 80, height: 40 })
    e.rotateTo('a', 90)
    expect(e.getObject('a')).toMatchObject({ x: 60, y: 70, width: 80, height: 40, rotation: 90 })
    expect(e.getObject('a')?.data).toBe(payload)
    expect(e.lastChange.value?.upserted).toHaveLength(1)
    expect(e.hitTest({ x: 100, y: 90 })).toBe('a')
    e.hide('a')
    expect(e.hitTest({ x: 100, y: 90 })).toBeUndefined()
    const json = e.exportJSON()
    const other = await create([])
    other.importJSON(json)
    expect(JSON.parse(other.exportJSON())).toEqual(JSON.parse(json))
    e.dispose()
    other.dispose()
  })
  it('retains content through undo and redos; does not record transient updates', async () => {
    const e = await create()
    e.moveTo('a', { x: 60, y: 70 })
    e.rotateTo('a', 45, { snap: false, recordHistory: false })
    e.moveTo('b', { x: 400, y: 200 }, { recordHistory: false })
    e.undo()
    expect(e.getObject('a')).toMatchObject({ x: 10, y: 20, rotation: 45 })
    expect(e.getObject('b')?.x).toBe(400)
    e.redo()
    e.remove('a')
    e.undo()
    expect(e.getObject('a')?.data).toEqual({ label: 'a' })
    const copy = e.duplicate('a')
    expect(e.getObject(copy)?.data).toEqual({ label: 'a' })
    e.clear()
    expect(e.objects.value).toEqual([])
    e.undo()
    expect(e.objects.value).toHaveLength(3)
    e.dispose()
  })
  it('supports atomic batches with selection, relative commands and rollback', async () => {
    const e = await create()
    e.batch(() => {
      e.select('a')
      e.translate('a', { x: 5, y: 5 })
      e.rotateBy('a', 15)
      e.rotateBy('a', 15)
    })
    expect(e.selectedIds.value).toEqual(['a'])
    expect(e.getObject('a')).toMatchObject({ x: 15, y: 25, rotation: 30 })
    e.undo()
    expect(e.getObject('a')?.rotation).toBe(0)
    expect(e.canUndo.value).toBe(false)
    expect(() => e.batch(() => {
      e.select('b')
      e.add(object('c'))
      e.resize('a', { width: -1, height: 10 })
    })).toThrow()
    expect(e.getObject('c')).toBeUndefined()
    expect(e.selectedIds.value).toEqual(['a'])
    e.add(object('c'))
    e.dispose()
  })
  it('uses locked/visible object semantics and group-expanded marquee selection', async () => {
    const e = await create([object(), object('b', 110, 70), object('c', 240, 100)])
    e.selectRect({ x: 20, y: 25, width: 2, height: 2 })
    expect(e.selectedIds.value).toEqual(['a'])
    const id = e.group(['a', 'b'])
    e.select('a')
    expect(e.selectedIds.value).toEqual(['a', 'b'])
    e.select('a', 'toggle')
    expect(e.selectedIds.value).toEqual([])
    e.select('a', 'replace', false)
    expect(e.selectedIds.value).toEqual(['a'])
    e.ungroup(id)
    e.undo()
    expect(e.getObject('b')?.groupId).toBe(id)
    e.updateObject('a', { groupId: undefined })
    expect(e.getObject('a')?.groupId).toBeUndefined()
    e.undo()
    expect(e.getObject('a')?.groupId).toBe(id)
    e.ungroup(id)
    e.selectAll()
    e.align('top')
    expect(e.objects.value.every(o => o.y === 20)).toBe(true)
    e.distribute('horizontal')
    expect(e.getObject('b')?.x).toBe(125)
    e.lock('b')
    e.select('b')
    expect(e.selectedIds.value).toEqual([])
    expect(() => e.moveTo('b', { x: 0, y: 0 })).toThrow('Locked')
    e.beginTransform({ id: 'b', kind: 'move', point: { x: 0, y: 0 } })
    e.updateTransform({ x: 50, y: 50 })
    e.endTransform()
    expect(e.getObject('b')?.x).toBe(125)
    e.dispose()
  })
  it('supports live shift modifiers, gesture history, cancellation and guides', async () => {
    const e = useLaycraft({
      driver: factory,
      objects: [object('a', 0, 0), object('b', 100, 100)],
      world: { mode: 'infinite', grid: { enabled: true, snap: true, size: 16 } },
    })
    await e.initialize()
    e.beginTransform({ id: 'a', kind: 'move', point: { x: 0, y: 0 } })
    e.updateTransform({ x: 59, y: 20 }, { axisLock: true })
    expect(e.getObject('a')).toMatchObject({ x: 60, y: 0 })
    expect(e.guides.value).toEqual([{ axis: 'x', position: 100 }])
    e.updateTransform({ x: 59, y: 20 }, {}, { snap: false })
    expect(e.getObject('a')).toMatchObject({ x: 59, y: 20 })
    expect(e.guides.value).toEqual([])
    expect(e.canUndo.value).toBe(false)
    e.endTransform()
    e.undo()
    expect(e.getObject('a')).toMatchObject({ x: 0, y: 0 })
    e.beginTransform({ id: 'a', kind: 'resize', direction: 'se', point: { x: 40, y: 30 } })
    e.updateTransform({ x: 80, y: 40 }, { preserveAspectRatio: true })
    expect(e.getObject('a')).toMatchObject({ width: 80, height: 60 })
    e.updateTransform({ x: 80, y: 40 })
    expect(e.getObject('a')).toMatchObject({ width: 80, height: 40 })
    e.endTransform(true)
    expect(e.getObject('a')).toMatchObject({ width: 40, height: 30 })
    e.beginTransform({ id: 'a', kind: 'rotate', point: { x: 20, y: -5 } })
    e.updateTransform({ x: 40, y: 15 }, { axisLock: true })
    e.endTransform()
    expect(e.getObject('a')?.rotation).toBe(90)
    e.dispose()
  })
  it('fits and validates the World and Viewport atomically', async () => {
    const e = useLaycraft({
      driver: factory,
      objects: [object()],
      world: { mode: 'fixed', width: 200, height: 100 },
      viewport: { width: 400, height: 200 },
    })
    await e.initialize()
    e.viewport.fit(20)
    expect(e.viewport.state.value.zoom).toBeCloseTo(1.6)
    const anchor = { x: 33, y: 44 }
    const w = e.viewport.screenToWorld(anchor)
    e.viewport.setZoom(2, anchor)
    expect(e.viewport.worldToScreen(w).x).toBeCloseTo(anchor.x)
    e.rotateTo('a', 45)
    e.moveTo('a', { x: 500, y: 500 })
    const g = e.getObject('a')!
    const radius = (g.width + g.height) / 2 * Math.SQRT1_2
    expect(g.x + g.width / 2 + radius).toBeCloseTo(200)
    expect(g.y + g.height / 2 + radius).toBeCloseTo(100)
    expect(() => e.world.resize(10, 10)).toThrow('does not fit')
    expect(e.getObject('a')).toEqual(g)
    expect(e.world.state.value).toMatchObject({ width: 200, height: 100 })
    expect(() => e.updateObject('a', { x: NaN })).toThrow()
    expect(() => e.updateObject('a', { zIndex: 2147483648 })).toThrow()
    e.dispose()
  })
})

it('uses Rust/Wasm by default after module initialization', async () => {
  // The explicit byte source is only required to initialize in the Node test
  // environment. Default and explicit factories share the compiled module.
  const warm = await factory(input())
  warm.dispose?.()
  const e = useLaycraft({ objects: [object()] })
  expect(e.ready.value).toBe(false)
  await e.initialize()
  e.moveTo('a', { x: 60, y: 70 })
  e.rotateTo('a', 45, { recordHistory: false })
  e.undo()
  // Field-level native history replay preserves the unrelated rotation.
  expect(e.getObject('a')).toMatchObject({ x: 10, y: 20, rotation: 45 })
  e.dispose()
})

it('normalizes all layer ranks in Rust/Wasm, including ties and boundary commands', async () => {
  const e = await create([
    { ...object('a'), zIndex: 200 }, { ...object('b'), zIndex: 100 }, { ...object('c'), zIndex: -100 },
  ])
  expect(e.renderOrder.value).toEqual(['a', 'b', 'c'])
  e.bringToFront('c')
  expect(e.objects.value.map(o => o.zIndex)).toEqual([2, 1, 0])
  e.bringForward('b')
  expect(e.objects.value.map(o => o.zIndex)).toEqual([2, 0, 1])
  e.sendBackward('b')
  expect(e.objects.value.map(o => o.zIndex)).toEqual([2, 1, 0])
  e.sendToBack('c')
  expect(e.objects.value.map(o => o.zIndex)).toEqual([1, 0, 2])
  e.undo()
  expect(e.objects.value.map(o => o.zIndex)).toEqual([2, 1, 0])
  e.dispose()
})
