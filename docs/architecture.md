# Architecture and driver contract

The Vue adapter is independent of content and geometry implementation. The current memory driver is a temporary reference implementation so the consumer API can be exercised before native code is available.

```text
Consumer Vue application
  | arbitrary slot components and opaque data
  v
@laycraft/vue
  | Vue state, DOM events, viewport presentation
  | geometry commands only
  v
LaycraftDriver
  | synchronous dispatch -> ChangeSet
  +-- createMemoryDriver (current preview)
  +-- Rust/Wasm bridge (future, not implemented)
```

## Driver

The exported `DriverFactory`, `DriverInit`, `LaycraftDriver`, `Command`, `DriverSnapshot` and `ChangeSet` interfaces are the integration boundary. They contain object IDs, positions, rectangular geometry, visibility, group membership, world/viewport state and selection; the driver never receives the object's payload. The adapter holds content in an ID-indexed map, combines it with geometry for rendering and merges both on export.

A factory receives initial geometry, world and viewport; it can synchronously or asynchronously return a driver. Its snapshot is the initial authoritative state, and each synchronous dispatch returns updated/removed geometry plus metadata. The adapter does not need to call the full snapshot for every pointer move.

```ts
import { useLaycraft, createMemoryDriver } from '@laycraft/vue'
import type { DriverFactory } from '@laycraft/vue'

const factory: DriverFactory = async (init) => {
  // Replace this with the eventual native bridge's lazy initialization.
  return createMemoryDriver(init)
}

const engine = useLaycraft({ driver: factory })
```

The future bridge must consume the same command union, return atomic changes, support hit testing, respect transform commit/cancel and history semantics, and release native resources in `dispose`. It should not hold references to DOM, Vue, or consumer content. Factories are initialized on client mount, never during SSR. Outside setup call initialize explicitly.

## Coordinates and state

Object x/y are world-space *unrotated* rectangle top-left coordinates. Positive x points right; positive y points down. Rotation is clockwise in degrees about the object center. Rendering in the Vue adapter is the DOM realization of that metadata. A world origin changes the fixed limits, not the convention for an object's x/y. Viewport translation is screen-space CSS pixels, and zoom maps world units into CSS pixels.

Pointer input is converted from client to local screen to world coordinates, then emitted to the driver as begin/update/end transform commands. The driver's undo state is authoritative; intermediate drag changes do not record history, while completion records one edit. A command can also originate from a consumer API without pointer input. Input and domain-specific rendering do not enter the geometry driver.

## Scope

The memory driver is deliberately replaceable; it is not the intended high-performance production engine. Rust implementation, Wasm bindings, separate framework-independent distribution, non-rectangular geometry, collaboration, and animation timelines are out of scope for this initial adapter.

## Compatibility with the native core

The [native core contract](../crates/laycraft-core/README.md) defines the intended Rust API. The adapter's provisional driver protocol uses normalized `upserted` (native `added` + `updated`), `removed`, and a full `renderOrder` sequence. A binding must cache native `renderOrder`, `world` and `viewport` when native changes return null for unchanged fields. It maps the adapter's tagged commands to the corresponding native execute/batch or gesture methods; the wire format is not asserted to be identical.

The preview driver's flat grouping and object-to-object snap guides are optional extensions not present in the initial native core contract. Its snapshot-based history also differs from native field-level history replay. A future binding must either supply these extensions or report them as unsupported; the present implementation does not claim native compatibility or native performance.
