import type { Component } from 'vue'
import QuickStart from '~/demos/QuickStart.vue'
import QuickStartCode from '~/demos/QuickStart.vue?raw'
import CoreExample from '~/demos/CoreExample.vue'
import CoreExampleCode from '~/demos/core-example.ts?raw'
import CoreRendererCode from '~/demos/CoreExample.vue?raw'
import WorldExample from '~/demos/WorldExample.vue'
import WorldCode from '~/demos/WorldExample.vue?raw'
import TransformExample from '~/demos/TransformExample.vue'
import TransformCode from '~/demos/TransformExample.vue?raw'
import LayerExample from '~/demos/LayerExample.vue'
import LayerCode from '~/demos/LayerExample.vue?raw'
import CompositionExample from '~/demos/CompositionExample.vue'
import CompositionCode from '~/demos/CompositionExample.vue?raw'
import ContentExample from '~/demos/ContentExample.vue'
import ContentCode from '~/demos/ContentExample.vue?raw'
import UploadExample from '~/demos/UploadExample.vue'
import UploadCode from '~/demos/UploadExample.vue?raw'
import SceneExample from '~/demos/SceneExample.vue'
import SceneCode from '~/demos/SceneExample.vue?raw'

export interface Snippet {
  title: string
  description: string
  code: string
  language?: string
  filename?: string
}
export interface Guide {
  title: string
  group: string
  description: string
  instruction?: string
  demo?: Component
  code?: string
  filename?: string
  language?: string
  before?: Snippet[]
  after?: Snippet[]
}

export const guides: Record<string, Guide> = {
  'get-started': {
    title: 'Install and create a canvas',
    group: 'Getting started',
    description: 'Create an editable scene in Vue with a single canvas and an object slot.',
    instruction: 'Drag an object, resize it with the handles, or rotate it with the circular handle.',
    demo: QuickStart, code: QuickStartCode, filename: 'App.vue',
    before: [{
      title: 'Install the Vue adapter',
      description: 'Install the Vue package. It includes the core engine as a dependency and requires Vue 3.5 or later.',
      code: 'npm install @ko-kage/laycraft-vue', language: 'bash',
    }],
    after: [{
      title: 'Create a shared engine',
      description: 'Use a shared engine to call editing methods from outside the canvas.',
      code: `const engine = useLaycraft({
  world: { mode: 'fixed', width: 800, height: 600 },
  objects: objects.value,
})

// After engine.ready.value is true:
engine.moveTo('a', { x: 100, y: 200 })`,
    }],
  },
  core: {
    title: 'Use the core driver',
    group: 'Engine',
    description: 'Use the framework-independent engine to create geometry, dispatch commands, and read scene state.',
    instruction: 'Move or rotate rectangle A. The preview renders geometry returned by the Rust/WebAssembly (Wasm) driver.',
    demo: CoreExample, code: CoreExampleCode, filename: 'core-example.ts', language: 'typescript',
    before: [{
      title: 'Install the core',
      description: 'Install the core package to use the engine from JavaScript or TypeScript.',
      code: 'npm install @ko-kage/laycraft-core', language: 'bash',
    }],
    after: [
      { title: 'Render the scene', description: 'Render the returned snapshot with your own DOM, SVG, or canvas renderer.', code: CoreRendererCode, language: 'vue', filename: 'CoreExample.vue' },
      { title: 'Use a custom Wasm source', description: 'Pass a URL, bytes, or a compiled WebAssembly module when hosting the engine separately.', code: `import { createWasmDriverFactory, normalizeWorld, normalizeViewport } from '@ko-kage/laycraft-core'

const createDriver = createWasmDriverFactory('/engine.wasm')
const driver = await createDriver({
  world: normalizeWorld({ mode: 'infinite' }),
  viewport: normalizeViewport({ width: 800, height: 600 }),
  objects: [],
})` },
      { title: 'Use the memory driver', description: 'Use the synchronous TypeScript reference implementation when needed.', code: `import { createMemoryDriver, normalizeWorld, normalizeViewport } from '@ko-kage/laycraft-core'

const driver = createMemoryDriver({
  world: normalizeWorld({ mode: 'infinite' }),
  viewport: normalizeViewport({ width: 800, height: 600 }),
  objects: [],
})
driver.dispatch({ type: 'clear' })` },
    ],
  },
  world: {
    title: 'Configure the world and viewport',
    group: 'Engine',
    description: 'Set the scene dimensions, origin, grid, and viewport. Fit, zoom, and pan change the view.',
    instruction: 'Zoom, pan, and fit the world. Drag objects to the edges to try the fixed bounds.',
    demo: WorldExample, code: WorldCode, filename: 'WorldExample.vue',
    after: [{
      title: 'Convert coordinates',
      description: 'Convert between world units and viewport pixels.',
      code: `const worldPoint = engine.viewport.screenToWorld({ x: 200, y: 100 })
const screenPoint = engine.viewport.worldToScreen(worldPoint)`,
    }, {
      title: 'Create an infinite world',
      description: 'Use infinite mode for a scene without fixed dimensions.',
      code: `const engine = useLaycraft({
  world: {
    mode: 'infinite',
    grid: { enabled: true, size: 20, snap: true },
  },
})`,
    }],
  },
  transforms: {
    title: 'Move, resize, and rotate objects',
    group: 'Engine',
    description: 'Transform objects with the selection handles or call the engine directly.',
    instruction: 'Use the controls or drag the object. Undo and redo each committed edit.',
    demo: TransformExample, code: TransformCode, filename: 'TransformExample.vue',
    after: [{
      title: 'Batch edits',
      description: 'Group multiple edits into one undoable operation.',
      code: `engine.batch(() => {
  engine.moveTo('card', { x: 200, y: 100 })
  engine.rotateTo('card', 45)
  engine.resize('card', { width: 240, height: 120 })
})`,
    }, {
      title: 'Align and group',
      description: 'Select objects and apply alignment, distribution, or grouping commands.',
      code: `engine.selectMultiple(['a', 'b', 'c'])
engine.align('center-y')
engine.distribute('horizontal')
const groupId = engine.group(['a', 'b'])
engine.ungroup(groupId)`,
    }],
  },
  layers: {
    title: 'Arrange layers',
    group: 'Engine',
    description: 'Move objects forward or backward. After reordering, zIndex 0 is the frontmost rank.',
    instruction: 'Right-click any rectangle or use the controls to change the stacking order.',
    demo: LayerExample, code: LayerCode, filename: 'LayerExample.vue',
    after: [{
      title: 'Set the layer rank',
      description: 'Set a rank directly or invoke a layer operation to normalize all ranks.',
      code: `engine.setZIndex('a', 0)
engine.bringToFront('a')
engine.sendToBack('a')
engine.bringForward('a')
engine.sendBackward('a')`,
    }],
  },
  composition: {
    title: 'Compose a layout',
    group: 'Vue adapter',
    description: 'Build a free-form board with data-driven cards, typography, and colors using one object slot.',
    instruction: 'Rearrange the cards, rotate them, and change their layer order.',
    demo: CompositionExample, code: CompositionCode, filename: 'CompositionExample.vue',
  },
  content: {
    title: 'Render and edit custom content',
    group: 'Vue adapter',
    description: 'Render any component in the object slot. Use the double-click event and context menu to implement content editing.',
    instruction: 'Double-click the note to edit its text. Right-click to change the font, text size, color, or layer.',
    demo: ContentExample, code: ContentCode, filename: 'ContentExample.vue',
    after: [{
      title: 'Add custom fonts',
      description: 'Place TTF, OTF, WOFF, or WOFF2 files in your fonts directory, then rebuild. The selector includes Latin and Japanese system font families alongside your files.',
      code: `const { fonts, resolveFont } = useLaycraftFonts(
  import.meta.glob<string>('./fonts/**/*.{ttf,otf,woff,woff2}', {
    eager: true, import: 'default', query: '?url',
  }),
)`,
    }, {
      title: 'Render different content types',
      description: 'Use a discriminated union and render each type through the same object slot.',
      code: `<template #object="{ object }">
  <img v-if="object.data.type === 'image'"
    :src="object.data.src" alt="" style="width: 100%; height: 100%; object-fit: contain">
  <video v-else-if="object.data.type === 'video'"
    :src="object.data.src" style="width: 100%; height: 100%" muted playsinline>
  </video>
  <span v-else>{{ object.data.text }}</span>
</template>`,
      language: 'vue',
    }, {
      title: 'Update content',
      description: 'Replace application data independently of geometry.',
      code: `engine.updateData('note', {
  text: 'Updated text',
  color: '#0f766e',
  background: 'transparent',
  fontId: 'ja-gothic',
  fontSize: 20,
})`,
    }],
  },
  upload: {
    title: 'Drop and upload assets',
    group: 'Vue adapter',
    description: 'Pass an upload handler that maps dropped files and world coordinates to scene objects.',
    instruction: 'Drop an image or choose a file. This example creates a local preview.',
    demo: UploadExample, code: UploadCode, filename: 'UploadExample.vue',
    after: [{
      title: 'Upload to your server',
      description: 'Replace the local preview handler with an upload request that returns persistent URLs.',
      code: `const upload: AssetUploadHandler<Content> = async (files, point) => {
  const form = new FormData()
  for (const file of files) form.append('files', file)
  const response = await fetch('/api/uploads', { method: 'POST', body: form })
  if (!response.ok) throw new Error('Upload failed')

  // Your API returns an array of uploaded assets.
  const assets: Content[] = await response.json()
  return assets.map((data, index) => ({
    id: crypto.randomUUID(),
    x: point.x + index * 20,
    y: point.y + index * 20,
    width: 160, height: 110, data,
  }))
}`,
    }],
  },
  scenes: {
    title: 'Save and restore a scene',
    group: 'Vue adapter',
    description: 'Export the world, geometry, and content as versioned JSON. Import the JSON to restore the scene.',
    instruction: 'Export JSON, move an object, then import the JSON to restore its previous position.',
    demo: SceneExample, code: SceneCode, filename: 'SceneExample.vue',
    after: [{
      title: 'Persist the document',
      description: 'Store JSON in your application storage or send it to your API.',
      code: `localStorage.setItem('scene', engine.exportJSON())

const saved = localStorage.getItem('scene')
if (saved) engine.importJSON(saved)`,
    }],
  },
  api: {
    title: 'API reference',
    group: 'Vue adapter',
    description: 'Look up public methods, canvas props, events, and slots.',
  },
}

export const apiGroups = [
  { title: 'Core driver', rows: [
    ['createWasmDriver(init)', 'Create the native Wasm driver.'],
    ['createWasmDriverFactory(source?)', 'Create a driver factory with a custom Wasm source.'],
    ['createMemoryDriver(init)', 'Create a synchronous TypeScript driver.'],
    ['driver.snapshot()', 'Read complete geometry and metadata.'],
    ['driver.dispatch(command, options?)', 'Apply a synchronous geometry command and receive a change set.'],
    ['driver.hitTest(point)', 'Find the topmost object at a world point.'],
    ['driver.dispose?.()', 'Release native resources.'],
  ] },
  { title: 'Vue engine', rows: [
    ['useLaycraft(options)', 'Create an engine with reactive scene state.'],
    ['useLaycraftFonts(files?)', 'List system and custom fonts; resolve a stored font ID to a CSS family.'],
    ['add(object), remove(id), clear()', 'Add, remove, or clear objects.'],
    ['getObject(id), updateObject(id, patch), updateData(id, data)', 'Read and update objects.'],
    ['moveTo(id, point), translate(id, delta)', 'Set or offset position.'],
    ['rotateTo(id, angle), rotateBy(id, delta), resize(id, size)', 'Transform geometry.'],
    ['select(id), selectMultiple(ids), clearSelection()', 'Manage selection.'],
    ['bringToFront(id), sendToBack(id), bringForward(id), sendBackward(id)', 'Reorder layers.'],
    ['group(ids), ungroup(groupId), align(alignment), distribute(direction)', 'Organize objects.'],
    ['undo(), redo(), batch(callback)', 'Manage edit history.'],
    ['exportJSON(), importJSON(json)', 'Serialize or restore a scene.'],
    ['world.configure(options), world.resize(width, height)', 'Configure the world.'],
    ['viewport.fit(), viewport.setZoom(zoom), viewport.panBy(x, y)', 'Control the viewport.'],
    ['objects, selectedIds, ready, canUndo, canRedo', 'Reactive state.'],
  ] },
  { title: 'Canvas props', rows: [
    ['v-model / modelValue', 'Controlled object list.'],
    ['engine', 'Shared Vue engine.'],
    ['world, viewport, driver', 'Controlled canvas options.'],
    ['editable, fitOnResize', 'Editability and automatic fitting.'],
    ['upload, layerLabels', 'File upload handler and layer menu labels.'],
  ] },
  { title: 'Canvas events and slots', rows: [
    ['@object-dblclick', 'Receive the object and mouse event.'],
    ['@change, @selection-change, @ready, @error', 'Observe changes, readiness, and errors.'],
    ['#object', 'Render object content.'],
    ['#context-menu', 'Add content-specific menu controls.'],
    ['#background, #selection, #resize-handle, #rotate-handle, #guide', 'Customize the editor presentation.'],
  ] },
]
