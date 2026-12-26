import { createWasmDriver, normalizeWorld, normalizeViewport, toGeometry } from '@ko-kage/laycraft-core'

export async function createScene() {
  const driver = await createWasmDriver({
    world: normalizeWorld({ mode: 'fixed', width: 500, height: 300 }),
    viewport: normalizeViewport({ width: 500, height: 300 }),
    objects: [
      toGeometry({ id: 'a', x: 45, y: 45, width: 160, height: 90, data: null }),
      toGeometry({ id: 'b', x: 260, y: 150, width: 160, height: 90, data: null }),
    ],
  })

  return {
    snapshot: () => driver.snapshot(),
    move: () => driver.dispatch({ type: 'translate', id: 'a', delta: { x: 30, y: 0 } }),
    rotate: () => driver.dispatch({ type: 'rotateBy', id: 'a', delta: 15 }),
    undo: () => driver.dispatch({ type: 'undo' }),
    dispose: () => driver.dispose?.(),
  }
}
