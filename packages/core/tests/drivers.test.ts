import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createMemoryDriver,
  createWasmDriverFactory,
  normalizeViewport,
  normalizeWorld,
  screenToWorld,
  toGeometry,
  worldToScreen,
} from '../src'
import type { DriverFactory, DriverInit } from '../src'

const bytes = Uint8Array.from(readFileSync(resolve(import.meta.dirname, '../src/generated/laycraft_wasm_bg.wasm'))).buffer
const init = (): DriverInit => ({
  world: normalizeWorld({ mode: 'infinite' }),
  viewport: normalizeViewport({ width: 400, height: 200 }),
  objects: [
    toGeometry({ id: 'a', x: 10, y: 20, width: 40, height: 30, data: null }),
    toGeometry({ id: 'b', x: 200, y: 80, width: 40, height: 30, data: null }),
  ],
})

const drivers: [string, DriverFactory][] = [
  ['memory', createMemoryDriver],
  ['Rust/Wasm', createWasmDriverFactory(bytes)],
]

describe.each(drivers)('%s driver (framework-independent)', (_, factory) => {
  it('edits geometry with undo/redo and hit testing', async () => {
    const driver = await factory(init())
    expect(driver.hitTest({ x: 12, y: 22 })).toBe('a')
    expect(driver.hitTest({ x: 999, y: 999 })).toBeUndefined()
    const change = driver.dispatch({ type: 'translate', id: 'a', delta: { x: 5, y: 0 } })
    expect(change.upserted.map((g) => [g.id, g.x])).toEqual([['a', 15]])
    expect(change.canUndo).toBe(true)
    driver.dispatch({ type: 'undo' })
    expect(driver.snapshot().objects.find((g) => g.id === 'a')?.x).toBe(10)
    driver.dispatch({ type: 'redo' })
    expect(driver.snapshot().objects.find((g) => g.id === 'a')?.x).toBe(15)
    driver.dispose?.()
  })

  it('selects, orders layers and rolls back failing batches', async () => {
    const driver = await factory(init())
    driver.dispatch({ type: 'select', ids: ['a', 'b'], mode: 'replace' })
    expect(driver.snapshot().selectedIds).toEqual(['a', 'b'])
    driver.dispatch({ type: 'layer', id: 'a', action: 'front' })
    expect(driver.snapshot().renderOrder.at(-1)).toBe('a')
    const before = driver.snapshot()
    expect(() => driver.dispatch({
      type: 'batch',
      commands: [
        { type: 'translate', id: 'a', delta: { x: 1, y: 1 } },
        { type: 'translate', id: 'missing', delta: { x: 1, y: 1 } },
      ],
    })).toThrow()
    expect(driver.snapshot()).toEqual(before)
    driver.dispose?.()
  })
})

it('converts between screen and world coordinates', () => {
  const view = normalizeViewport({ width: 400, height: 200, zoom: 2, panX: 10, panY: -20 })
  const point = { x: 30, y: 40 }
  expect(screenToWorld(view, worldToScreen(view, point))).toEqual(point)
})

it('rejects use after the Wasm driver is disposed', async () => {
  const driver = await createWasmDriverFactory(bytes)(init())
  driver.dispose?.()
  driver.dispose?.()
  expect(() => driver.snapshot()).toThrow('disposed')
})
