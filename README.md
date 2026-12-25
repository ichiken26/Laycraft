# Laycraft

A content-agnostic, headless 2D editing engine interface.

Laycraft separates the geometry and editing state of a scene from the presentation of its objects. A Vue adapter provides declarative rendering, input handling, reactive state, and a programmatic editing API. The engine never needs to understand the content rendered inside an object.

**Status: adapter preview.** This repository currently implements `@laycraft/vue` with a replaceable driver interface and a provisional TypeScript memory driver. Rust and WebAssembly are not implemented yet. No package has been published.

## Development

Requires Node.js 20.19+ (or 22.12+).

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run dev # interactive generic example
```

## Usage

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { LaycraftCanvas } from '@laycraft/vue'
import type { LaycraftObject } from '@laycraft/vue'
import '@laycraft/vue/style.css'

type Content = { label: string }
const objects = ref<LaycraftObject<Content>[]>([
  {
    id: 'a',
    x: 100, y: 120, width: 160, height: 100,
    rotation: 0, zIndex: 0, locked: false, visible: true,
    data: { label: 'A' },
  },
])
</script>

<template>
  <LaycraftCanvas
    v-model="objects"
    :world="{ mode: 'fixed', width: 800, height: 600 }"
    fit-on-resize
    style="height: 480px"
  >
    <template #object="{ object, selected }">
      <div :class="{ selected }">{{ object.data.label }}</div>
    </template>
  </LaycraftCanvas>
</template>
```

For controlled operations, create an engine through `useLaycraft()` and pass it to `LaycraftCanvas`.

- [Vue API and usage](docs/vue.md)
- [Driver contract and architecture](docs/architecture.md)
- [Typed Vue example](examples/basic/App.vue)

## Scope

- Geometry, fixed or infinite world, viewport transforms, selection, hit testing
- Object movement, rotation, resize, grid/edge snapping, layer order, flat groups and alignment
- Programmatic editing, undo/redo, batch operations, JSON serialization
- Scoped slots for arbitrary Vue-rendered content and editing controls
- Replaceable driver, deferred initialization for a future Wasm driver

Content rendering, persistence, application data, and animation timing belong to the consumer. The adapter does not provide a native engine or collaborative editing.
