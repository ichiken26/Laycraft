# Architecture and driver contract

Laycraft separates geometry and editing state from DOM presentation and opaque consumer content.

```text
Consumer Vue application
  | arbitrary slot components and opaque data
  v
@ko-kage/laycraft-vue
  | reactive state, DOM events, viewport presentation
  | geometry commands only
  v
@ko-kage/laycraft-core (framework-independent)
  | driver contract types, geometry helpers
  v
LaycraftDriver
  +-- createWasmDriver (default)
  |      | wasm-bindgen / serde-wasm-bindgen
  |      v
  |   laycraft-wasm
  |      |
  |      v
  |   laycraft-core (pure Rust)
  |
  +-- createMemoryDriver (explicit synchronous reference implementation)
```

## Driver boundary

The exported `DriverFactory`, `DriverInit`, `LaycraftDriver`, `Command`,
`DriverSnapshot` and `ChangeSet` interfaces are the integration boundary. The
driver receives geometry, visibility, flat group membership, World/Viewport
state and selection; it does not receive consumer payloads. The adapter holds
content by object ID and merges it with geometry for rendering and export.

A factory may asynchronously return a driver. Its initial snapshot contains
the authoritative geometry and metadata. Subsequent synchronous dispatches
return only upserted/removed geometry and current metadata, including
canonical back-to-front render order (descending layer rank, 0 frontmost after normalization), guides, selection and history flags.
Wasm calls serialize native structs directly to JavaScript objects, not JSON
strings. The binding caches the render order and invalidates it only on a
native order change. All geometry calculations and history for the Wasm driver
are handled by the Rust core.

`useLaycraft()` and controlled `LaycraftCanvas` use the Wasm driver by default.
Initialization occurs on Vue client mount or explicit `initialize()`; SSR
renders initial content without loading Wasm. Each factory invocation creates
a separate native engine. The compiled module is shared; `dispose()` releases
native scene memory. `createMemoryDriver` can be explicitly supplied for a
synchronous reference implementation.

## Coordinates and state

Object x/y are world-space unrotated rectangle top-left coordinates.
Positive x points right; positive y points down. Rotation is clockwise degrees
about the center. World origin changes fixed limits, not x/y conventions.
Viewport translation is screen-space CSS pixels, and zoom maps World units
to pixels.

Pointer input travels from client to local screen to World coordinates,
then is dispatched as begin/update/end transform commands. Rust computes
rotated hit testing, anchor-preserving resizing, axis-lock, angle snapping,
grid and object-edge snapping, group translation, bounds, and history.
A gesture creates one undo entry when committed, or reverts when canceled.
While dragging, initial geometry and stationary snap rectangles are cached;
per-frame previews validate and return changed objects only.

The core owns geometry and history. Selection and viewport are not history
entries. Non-recorded single-object updates are optimized for external
motion; undo/redo replay historically changed fields without replacing
unrelated transient fields. The TypeScript reference driver retains its
original snapshot-based history behavior.

## Scope

See the [native core contract](../crates/laycraft-core/README.md) for native
types, coordinate conventions and constraints. See [Wasm bindings](../crates/laycraft-wasm/README.md)
for build and lifecycle requirements. Flat groups, rotated rectangle hit and
marquee tests, object-to-object snap guides, all adapter commands, and mixed
selection/geometry atomic batches are supported by Wasm. Custom pivots,
hierarchical groups, non-rectangular geometry, collaboration and animation
timelines remain out of scope.
