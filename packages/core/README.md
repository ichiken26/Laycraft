# @ko-kage/laycraft-core

Framework-independent Laycraft engine for JavaScript. Functional pre-release (APIs may change before 1.0).

```sh
npm install @ko-kage/laycraft-core
```

No Rust toolchain is required.

It contains the Rust/Wasm driver, a synchronous TypeScript reference driver,
the geometry-only driver contract types, and coordinate helpers. UI adapters
such as [`@ko-kage/laycraft-vue`](../vue/README.md) build on it; use it directly to
write another adapter or to edit scenes without a UI framework.

```ts
import { createWasmDriver, normalizeViewport, normalizeWorld, toGeometry } from '@ko-kage/laycraft-core'

const driver = await createWasmDriver({
  world: normalizeWorld({ mode: 'infinite' }),
  viewport: normalizeViewport({ width: 800, height: 600 }),
  objects: [toGeometry({ id: 'a', x: 0, y: 0, width: 120, height: 80, data: null })],
})
driver.dispatch({ type: 'translate', id: 'a', delta: { x: 10, y: 0 } })
driver.dispose?.()
```

The Wasm module loads lazily on the first driver creation, never at import
time. The compiled module ships separately as `@ko-kage/laycraft-core/engine.wasm`;
pass a URL, bytes or compiled module to `createWasmDriverFactory(source)` for
custom hosting or Node. `createMemoryDriver` is a dependency-free reference
implementation of the same contract.

See the [driver contract and architecture](../../docs/architecture.md).
