# Laycraft

A content-agnostic, headless 2D editing engine.

Laycraft separates the geometry and editing state of a scene from the presentation of its objects. A Vue adapter provides declarative rendering, input handling, reactive state, and a programmatic editing API. The engine never needs to understand the content rendered inside an object.

**Status: functional pre-release.** `@ko-kage/laycraft-vue` uses the Rust/Wasm engine by default. A TypeScript memory driver remains available as an explicit reference/fallback. Published on npm as [`@ko-kage/laycraft-vue`](https://www.npmjs.com/package/@ko-kage/laycraft-vue) and [`@ko-kage/laycraft-core`](https://www.npmjs.com/package/@ko-kage/laycraft-core); APIs may change before 1.0.

## Documentation

[Interactive documentation](https://laycraft-docs.kokage-studio.com) · [Documentation source and deployment setup](docs/web/README.md)

## Development

Requires Node.js 20.19+ (or 22.12+), a stable Rust toolchain, the Wasm target, and the pinned wasm-bindgen CLI.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.105 --locked
npm ci
npm run typecheck
npm test
npm run build
npm run dev # interactive generic example
```

## Usage

```sh
npm install @ko-kage/laycraft-vue
```

This installs the engine package `@ko-kage/laycraft-core` as a dependency. Vue 3.5+ is a peer dependency. Use `npm install @ko-kage/laycraft-core` alone to drive the engine without Vue.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { LaycraftCanvas } from '@ko-kage/laycraft-vue'
import type { LaycraftObject } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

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

The Wasm engine initializes asynchronously on client mount; the canvas renders its initial content during SSR without loading Wasm. For programmatic operations, use `useLaycraft()` and pass the engine to `LaycraftCanvas`. Check `ready` before editing; outside Vue setup call `await engine.initialize()` and dispose it when done.

During development, root npm scripts build the Wasm binary and bindings automatically. To try unreleased changes in a separate project, run `npm run build` and `npm pack -w @ko-kage/laycraft-core -w @ko-kage/laycraft-vue`, then install both resulting tarballs. No Rust toolchain is required by consumers of the built package. `npm run example:build` builds the example against the actual package output, including the standalone Wasm and CSS assets.

- [Framework-independent engine package](packages/core/README.md)
- [Vue API and usage](docs/vue.md)
- [Driver contract and architecture](docs/architecture.md)
- [Rust Core](crates/laycraft-core/README.md)
- [Wasm bindings](crates/laycraft-wasm/README.md)
- [Typed Vue example](examples/basic/App.vue)

## Scope

- Geometry, fixed or infinite world, viewport transforms, selection, hit testing
- Object movement, rotation, resize, grid/edge snapping, layer order, flat groups and alignment
- Programmatic editing, undo/redo, batch operations, JSON serialization
- Scoped slots for arbitrary Vue-rendered content and editing controls
- Replaceable driver, lazy Wasm initialization and a geometry-only JS/Wasm protocol

Content rendering, persistence, application data, and animation timing belong to the consumer. The native core is available separately as a Rust crate. Collaboration, hierarchical groups, and animation timelines are not implemented.
