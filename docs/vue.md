# Vue adapter

## Ownership

Use **one** of these modes for the lifetime of a canvas.

- **Controlled:** use `v-model` with optional `world`, `viewport`, and `driver` props. The adapter owns the engine. It emits normalized records after geometry/content changes. Replace the array to load a new external scene; this resets selection and history. Do not mutate the array in place or echo a cloned array for each emitted update.
- **Shared:** create `useLaycraft<T>(options)` and use `:engine="engine"`. The composable is the owner; configure the world and viewport through it. This mode does not emit model updates. Keep the engine instance stable until unmount. One editing canvas per engine is supported.

Records and state refs are read-only by convention: use commands to edit geometry. The `data` field is opaque to the driver. Use `updateData(id, data)` to replace it; content updates are not geometry history. Duplicates reuse the content reference, so clone it explicitly if independent mutable content is needed.

```ts
const engine = useLaycraft<{ label: string }>({
  objects: [{ id: 'a', x: 32, y: 64, width: 120, height: 80, data: { label: 'A' } }],
  world: {
    mode: 'fixed',
    width: 1920,
    height: 1080,
    origin: 'top-left',
    bounds: 'restrict',
    grid: { enabled: true, size: 16, snap: true },
  },
  viewport: { width: 'auto', height: 'auto', zoom: 1, minZoom: 0.1, maxZoom: 5 },
})
```

Import the stylesheet once per application: `import '@ko-kage/laycraft-vue/style.css'`.

## Components and slots

`LaycraftCanvas` accepts `modelValue`, `engine`, `driver`, `world`, `viewport`, `editable` (default true), `fitOnResize` (default false), `upload`, and `layerLabels`. Set an explicit container height. In controlled mode numeric viewport dimensions also become CSS dimensions; measured viewport size follows the container. In shared mode size the element using CSS. Fit changes only the viewport, not the world or objects.

```vue
<LaycraftCanvas :engine="engine" :editable="editing" fit-on-resize>
  <template #object="{ object, selected }">
    <Content :data="object.data" :selected="selected" />
  </template>
  <template #background="{ world }">
    <Background :world="world" />
  </template>
  <template #selection="{ object }">
    <Selection :object="object" />
  </template>
  <template #resize-handle="{ object, direction }">
    <ResizeHandle :object="object" :direction="direction" />
  </template>
  <template #rotate-handle="{ object }">
    <RotateHandle :object="object" />
  </template>
  <template #guide="{ guide }">
    <Guide :guide="guide" />
  </template>
</LaycraftCanvas>
```

The surrounding components in this example are consumer-defined. Default selection outlines, eight resize handles, one rotation handle, grid background, and guide styling are provided. Handle wrappers retain the adapter's input handling; slots change their appearance. Custom content must fit the geometry rectangle or accept that visual overflow is not hit-tested.

`LaycraftItem` is also exported as a low-level presentational wrapper for custom rendering. It accepts `object`, `selected`, default and `overlay` slots, and does not attach an engine or handle gestures by itself.

Events: `update:modelValue` (controlled only), `change` (geometry ChangeSet), `selection-change` (IDs), `object-dblclick` (object, MouseEvent), `ready`, and `error`. Content replacement emits a controlled model update even though it is not a geometry command. In shared mode subscribe to the reactive objects ref.

## Editing content and layers

Right-click an object to move it to the front, forward one layer, backward one layer or to the back. Lower `zIndex` means closer to the front, and every layer action normalizes all ranks to contiguous integers (front = 0). `renderOrder` is still back-to-front; equal indices draw later objects above earlier ones. CSS stacking is handled separately by the canvas. If supplying a raw pre-v2 object array rather than importing versioned JSON, migrate its indices before passing it to the engine.

The default menu is geometry-only; extend it via the `context-menu` slot with any content-specific controls. Double-click emits the hit object, allowing applications to choose which content can be edited. Mark inputs and other interactive slot elements with `data-laycraft-interactive` so pointer gestures do not interfere.

```vue
<LaycraftCanvas :engine="engine" @object-dblclick="editContent">
  <template #object="{ object }">
    <input v-if="editingId === object.id" data-laycraft-interactive
      :value="object.data.text"
      @change="engine.updateData(object.id, { ...object.data, text: $event.target.value })" />
    <Content v-else :data="object.data" />
  </template>
  <template #context-menu="{ object, close }">
    <ContentSettings :object="object" @done="close()" />
  </template>
</LaycraftCanvas>
```

The [basic example](../examples/basic/App.vue) demonstrates editable text and transparent rectangles, font size, color palettes and HEX fields for text, background and borders. These data types and presentation choices are deliberately application-defined rather than part of the Rust engine.

## Choose fonts

Use `useLaycraftFonts()` to list Latin and Japanese system font families. To include custom TTF, OTF, WOFF, or WOFF2 files, pass their URLs from your own directory or manifest.

```ts
import { useLaycraftFonts } from '@ko-kage/laycraft-vue'

const { fonts, resolveFont } = useLaycraftFonts(
  import.meta.glob<string>('./fonts/**/*.{ttf,otf,woff,woff2}', {
    eager: true, import: 'default', query: '?url',
  }),
)
```

Store the selected font's `id` in your object data and render `resolveFont(object.data.fontId).family` as CSS `font-family`. Rebuild after adding files. The browser loads file-backed fonts on demand; the adapter removes its font registrations on unmount. Use a stable path-to-URL map for remotely hosted fonts. If a saved font ID is missing, `resolveFont()` returns the default family. The `errors` ref reports font loading failures. System fonts depend on the device; include licensed font files for consistent typography.

## File drop and custom uploads

Pass an `AssetUploadHandler<T>` to `upload` to accept file drops. It receives all dropped `File` objects and the drop point in World coordinates. Return object inputs to add them together as one undoable operation, or return nothing if the application handles placement itself. The adapter never chooses an upload endpoint or sends files by itself. Errors are emitted through `error`.

```ts
const upload: AssetUploadHandler<{ src: string }> = async (files, point) => {
  const form = new FormData()
  files.forEach(file => form.append('files', file))
  const response = await fetch(applicationUploadUrl, { method: 'POST', body: form })
  if (!response.ok) throw new Error('Upload failed')
  const urls: string[] = await response.json() // Application-defined response contract
  return urls.map((src, index) => ({
    id: crypto.randomUUID(),
    x: point.x + index * 20,
    y: point.y + index * 20,
    width: 160,
    height: 100,
    data: { src },
  }))
}
```

```vue
<LaycraftCanvas :engine="engine" :upload="upload" />
```

The example uses local object URLs without a server. Configure authentication, validation, storage, and cleanup in the application. The adapter prevents overlapping uploads and ignores a completed upload after unmount. For permanent storage, use persistent URLs in your object payload.

## Composable

Reactive values: `renderOrder`, `ready`, `error`, `objects`, `selectedIds`, `selectedObjects`, `guides`, `canUndo`, `canRedo`, `lastChange`, `world.state`, `viewport.state`. The default Rust/Wasm driver and custom factories initialize asynchronously on client mount. Wait for `ready` before calling edit commands. Outside component setup, call `await engine.initialize()`, then `engine.dispose()` when finished. For a synchronous TypeScript reference driver, explicitly pass `driver: createMemoryDriver`.

```ts
import { useLaycraft, createMemoryDriver, createWasmDriverFactory } from '@ko-kage/laycraft-vue'

// Default (Rust/Wasm), initialized on client mount
const engine = useLaycraft()

// Optional synchronous reference driver
const reference = useLaycraft({ driver: createMemoryDriver })

// Optional explicit Wasm URL or bytes (e.g. custom hosting or Node)
const custom = useLaycraft({ driver: createWasmDriverFactory('/laycraft_wasm_bg.wasm') })
```

The compiled Wasm module is shared, but each driver owns its own native engine and history. The first successful initialization determines the module source; separate canvases never share scene state.

| Operation | Methods |
|---|---|
| Lifecycle | initialize, dispose |
| Objects | add, getObject, remove, duplicate, clear, updateObject, updateData, replaceObjects |
| Transform | moveTo, translate, rotateTo, rotateBy, resize |
| Selection | select, selectMultiple, selectAll, deselect, clearSelection, selectRect, hitTest |
| Layer order | bringToFront, sendToBack, bringForward, sendBackward, setZIndex |
| Flags | lock, unlock, show, hide |
| Alignment | align, distribute |
| Groups | group, ungroup |
| History | undo, redo, clearHistory, batch |
| Pointer bridge | beginTransform, updateTransform, endTransform |
| Scene | exportJSON, importJSON |

```ts
engine.moveTo('a', { x: 100, y: 200 })
engine.translate('a', { x: 16, y: -16 })
engine.rotateTo('a', 45)
engine.resize('a', { width: 280, height: 120 })
engine.updateObject('a', { x: 300, y: 200, rotation: 90 })
engine.select('a')
engine.align('center-x')
engine.bringToFront('a')

engine.batch(() => {
  engine.moveTo('a', { x: 100, y: 100 })
  engine.rotateBy('a', 15)
}, { snap: false })

const json = engine.exportJSON()
engine.importJSON(json)
```

Use synchronous batches, with options at the batch level. Commands run sequentially in the driver; queries during the callback still read the pre-batch state. Batch supports geometry/object edits and selection, not scene replacement, content edits, history control or viewport commands. A failing command rolls back the entire batch, including selection and pending payload writes. Selection, alignment and distribution use IDs; alignment/distribution default to selected IDs.

IDs must be unique across the current history. Removed payloads are retained to allow undo/redo; clearing history releases removed payloads. Import/replace starts a new scene. Serialization requires JSON-compatible data; runtime content may contain other JavaScript values but is not guaranteed to round-trip. The scene format is versioned (v2). v1 imports are automatically migrated to preserve their visual layer order.

## World and viewport

Fixed worlds have positive width and height, optional centered origin, and a `restrict` (default) or `free` bounds policy. Infinite worlds do not constrain coordinates. Bounds use the rotated rectangle; the native driver rejects a change atomically if an object is too large to fit a restricted world. Object x/y are the unrotated top-left, rotation is clockwise in degrees about the object center, and positive y points down.

```ts
engine.world.configure({ mode: 'infinite', origin: 'center' })
engine.world.configure({ mode: 'fixed', width: 800, height: 600 })
engine.world.resize(1600, 1200)
engine.world.setBounds('restrict')
engine.world.setOrigin('center')
engine.world.setGrid({ size: 32, enabled: true, snap: true })

engine.viewport.resize(960, 540)
engine.viewport.setZoom(0.5)
engine.viewport.zoomIn()
engine.viewport.zoomOut()
engine.viewport.panTo(100, 200)
engine.viewport.panBy(20, -10)
engine.viewport.fit()
engine.viewport.reset()

const p = engine.viewport.screenToWorld({ x: 20, y: 30 })
engine.viewport.worldToScreen(p)
```

Viewport pan is in CSS pixels; zoom is a unitless positive scale. `fit(padding?)` fits the fixed world or visible object bounds. `setZoom(zoom, anchor?)` keeps the specified screen point stable, defaulting to viewport center.

## External animation

Use a consumer animation loop for timing and interpolation, not the engine. For an external geometry update:

```ts
engine.updateObject('a', { x: 180, rotation: 15 }, {
  snap: false,
  recordHistory: false,
})
```

The consumer can also animate the contents of its object slot independently: the adapter applies geometry transforms to an outer wrapper. Cancel the consumer's animation loop on unmount. Geometry changes made without recording history invalidate redo; content changes do not enter geometry history. Do not issue independent geometry commands during an active pointer transform: finish or cancel the gesture first.

## Input and current limits

- Pointer drag, rectangle selection, modifier-click multi-select, grouped translation. Shift constrains a move axis, maintains aspect ratio when resizing, or snaps rotation to 15 degrees.
- Middle-button drag or Space + drag pans; Ctrl/Cmd + wheel zooms about the pointer.
- Ctrl/Cmd+A/Z/Y/C/X/V/D, Shift+Ctrl/Cmd+Z, Delete/Backspace and arrow keys operate on the focused editing canvas. Copy/cut/paste use an in-memory canvas clipboard, not the OS clipboard.
- Edit mode off prevents input-driven editing; explicit programmatic API calls still work.
- Resize and rotation handles operate on a single unlocked object. Flat groups support selection/translation; multi-object rotation/resize and nested groups are not implemented.
- Single-pointer touch editing is supported through pointer events; pinch, multi-touch gestures and arbitrary path snapping are not implemented.
- The provisional driver implements rectangular geometry and keeps up to 100 undo snapshots. It is not performance-tuned for very large scenes.
