# Laycraft Core

Renderer-, framework-, and content-independent Rust engine for editing 2D scenes.
The core runs natively and targets `wasm32-unknown-unknown`. A separate Wasm
binding is responsible for exposing it to JavaScript; this crate never accesses
the DOM, JavaScript runtime, storage, network, or application-owned content.

## Build and verify

From the repository root:

```sh
cargo fmt --manifest-path crates/laycraft-core/Cargo.toml --check
cargo test --manifest-path crates/laycraft-core/Cargo.toml
cargo clippy --manifest-path crates/laycraft-core/Cargo.toml --all-targets -- -D warnings
rustup target add wasm32-unknown-unknown
cargo build --manifest-path crates/laycraft-core/Cargo.toml --target wasm32-unknown-unknown --release
```

The last command builds the Rust library for Wasm, not the JavaScript bindings
or a standalone browser-loadable Wasm module.

## Core / adapter contract

- `Object` carries only geometry and editing metadata: `id`, `x`, `y`,
  `width`, `height`, `rotation`, `zIndex`, `locked`, `visible`, optional `groupId`. Application
  `data` stays in the adapter and is associated by ID.
- All positions are World units. X increases right, Y down. The position
  represents the **unrotated top-left**. Rotation is clockwise degrees around
  the center, equivalent to CSS `rotate(deg)` with center transform origin.
  Rotation is not restricted to a 0–360° range.
- Width and height are strictly positive; all geometry and viewport numbers
  must be finite. IDs are nonempty and unique. Z indices are signed 32-bit
  integers (the Z dimension is ordering, not depth).
- Draw back-to-front by descending `zIndex` (lower values are in front), with equal indices preserving
  insertion order (later insertion is on top). `render_order` / changeset
  `renderOrder` report that canonical order. Hit tests are front-to-back and
  use the inverse rotation, not an axis-aligned approximation.
- Fixed World bounds may be restricted or free. Restricted bounds constrain
  the object's **rotated** bounding box; an object that cannot fit is rejected
  atomically. Near boundaries a rotation/resize can consequently shift the
  center or opposite anchor. Center origin places fixed World edges at
  ±width/2 and ±height/2; top-left origin uses [0, width] × [0, height].
- Grid snapping affects placement and translation, not rotation or resize. During drag, rotated bounding edges/centers of stationary visible objects can snap within 6 screen pixels. Guides report accepted snap positions and clear on commit or cancel.
  Rotation snaps only when a gesture supplies an angle step (e.g. 15°).
  Snapping precedes boundary constraints. Alignment/distribution use rotated
  axis-aligned extents, not content geometry.
- Locked objects cannot be selected or geometrically transformed by commands
  or gestures; hidden objects cannot be selected and are excluded from hit
  tests. Locked visible objects remain in hit tests; the adapter can ignore
  those hits when deciding selection. Explicit removal, metadata updates,
  layer changes, and World constraints remain available.
- JSON fields use camelCase except kebab-case enum values such as
  `top-left`, `center-x` and resize handle directions (`n`, `ne`, etc.).
- Viewport width/height are resolved numeric CSS pixels; the adapter resolves
  `'auto'` with DOM measurements. Pointer coordinates passed to a gesture
  are **World** coordinates, produced from viewport-local pixels by
  `viewport.screen_to_world` after subtracting the viewport DOM origin.
  The conversion is `screen = world * zoom + pan`. Pan is CSS pixels.
  `fit` centers the fixed World or visible content for infinite Worlds.
- Mutating APIs return a `ChangeSet` or a typed `EngineError`. A failed
  command/batch leaves state unchanged. A failed gesture update leaves the
  last valid preview; the caller may continue, end or cancel the gesture.

### Serialization example

```json
{
  "version": 2,
  "world": {
    "mode": "fixed",
    "width": 1920,
    "height": 1080,
    "origin": "top-left",
    "bounds": "restrict",
    "grid": { "enabled": true, "size": 16, "snap": true }
  },
  "objects": [
    {
      "id": "object-1",
      "x": 100,
      "y": 200,
      "width": 300,
      "height": 120,
      "rotation": 45,
      "zIndex": 0,
      "locked": false,
      "visible": true
    }
  ]
}
```

An infinite World is `{"mode":"infinite","origin":"top-left"}`. Fixed
World width/height are required; other fields have defaults (top-left,
restrict, grid disabled). The engine validates scene version and all
objects on import; import replaces scene and resets selection/history.
Viewport is independent and not persisted by Core.

### Commands and binding direction

Use `Engine::execute(command, options)` or `Engine::batch(commands, options)`
as the shared mutation path. Commands are tagged enums that serialize as:

```json
{"type":"moveTo","id":"object-1","position":{"x":120,"y":240}}
```

```json
{"type":"updateObject","id":"object-1","patch":{"rotation":30,"zIndex":3}}
```

Options default to `{"snap":true,"recordHistory":true}`. For external
animation use an update patch with both disabled. Non-recorded patches
avoid cloning the whole scene; they do not create history entries.
History replays only fields affected by recorded changes, preserving unrelated
transient field updates. A later edit to the same historically modified field
is overwritten when that history entry is replayed.

```rust
use laycraft_core::{
    Engine, World, Viewport, Object, Point, OperationOptions, ObjectPatch,
};

let mut engine = Engine::new(World::default(), vec![], Viewport::default())?;
let options = OperationOptions::default();
engine.add(Object {
    id: "object-1".into(),
    x: 40.0, y: 60.0, width: 100.0, height: 50.0,
    rotation: 0.0, z_index: 0, locked: false, visible: true, group_id: None,
}, options)?;

engine.begin_drag("object-1", Point::new(50.0, 70.0), options)?;
let _preview = engine.update_gesture(Point::new(70.0, 100.0), None)?;
engine.end_gesture()?;
engine.undo()?;

let _changes = engine.update_object("object-1", ObjectPatch {
    rotation: Some(45.0), ..Default::default()
}, OperationOptions { snap: false, record_history: false })?;
# Ok::<(), laycraft_core::EngineError>(())
```

### ChangeSet

`added` / `updated` contain full geometry objects for affected IDs only;
`removed` contains deleted IDs. `renderOrder` is a full back-to-front
ID sequence when the order changes, otherwise null. `selectedIds` always
contains current selection and `guides` describes active snap lines. `world` and `viewport` are null unless changed;
`canUndo` / `canRedo` give current history flags. The adapter merges the
geometry with its own content. To restore a deleted object's content through
undo, the adapter must preserve corresponding content history itself.

### API mapping

| Adapter intent | Rust API |
| --- | --- |
| Initial configuration | `Engine::new(world, objects, viewport)` |
| Add, remove, duplicate, clear | `add`, `remove`, `duplicate` (caller supplies new ID), `clear` |
| Move, rotate, resize, update | `move_to`, `translate`, `rotate_to`, `rotate_by`, `resize`, `update_object` |
| Lock, hide, set layer | `set_locked`, `set_visible`, `set_z_index`, `layer(LayerOperation)` |
| Select, hit test, marquee | `select`, `select_multiple`, `select_all`, `deselect`, `clear_selection`, `select_rect`, `hit_test`, `hit_test_all` |
| Align, distribute | `align(Alignment)`, `distribute(Distribution)` |
| Change World options | `set_world` (replace options atomically) |
| Viewport | `set_viewport`, `set_zoom`, `pan_to`, `pan_by`, `fit` |
| Pointer down | `begin_drag`, `begin_rotate`, `begin_resize` |
| Pointer move / up / cancel | `update_gesture`, `end_gesture`, `cancel_gesture` |
| History | `undo`, `redo`, `clear_history`, `can_undo`, `can_redo` |
| Import and export | `import_json`, `export_json`, `replace_scene` |

Gestures use initial geometry to avoid cumulative drag and resize errors;
rotation accumulates angle across the ±180° boundary. Resizing uses eight
local-axis handles and keeps the opposite edge/corner anchored (subject to
World bounds). Dragging an already-selected object moves the selection
together with a common translation. Rotate and resize gestures affect one
object. Each completed gesture is one history entry; cancel restores its
initial state. Selection and viewport operations are not undoable. Commands
that would mutate the scene, selection, or viewport mid-gesture are rejected.

## Extended driver operations

Flat group membership is an optional string ID; `Group` merges existing
groups of the target unlocked objects, and `Ungroup` clears membership.
`Select` supports replace/add/remove/toggle and optional group expansion.
`SelectIntersecting` uses a separating-axis test for marquee intersection;
the native `select_rect` method remains full-containment selection.
`AlignIds` and `DistributeIds` use explicit IDs. Selection commands and
geometry commands can run in the same atomic batch.
`update_gesture_with_modifiers` supports dynamic axis lock, aspect lock,
angle snapping, and snapping overrides. `fit_with_padding` accepts screen
pixel padding.

## Scope of this version

This native library has no DOM or JavaScript dependencies. The separate
[Wasm binding](../laycraft-wasm/README.md) implements the Vue driver protocol.
Hierarchical groups, custom pivots, non-rectangular objects, animated timelines,
collaborative editing and spatial indexing remain out of scope. History is
bounded (100 entries by default) and stores scene snapshots. Command batches
clone scenes; gestures cache initial geometry and stationary snap rectangles,
then validate and update changed objects only. Non-recorded single-object
patches avoid whole-scene cloning. Benchmark large scenes before introducing
spatial indexes or more compact history.

Version 1 scenes are migrated on import to preserve the original stacking order using the version 2 rank convention.
