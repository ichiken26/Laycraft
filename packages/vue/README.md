# @ko-kage/laycraft-vue

Vue 3.5+ adapter for Laycraft. Functional pre-release (APIs may change before 1.0). Uses Rust/Wasm by default.

```sh
npm install @ko-kage/laycraft-vue
```

`vue` (3.5+) is a peer dependency; `@ko-kage/laycraft-core` is installed automatically. No Rust toolchain is required.

```ts
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const engine = useLaycraft<{ label: string }>({
  world: { mode: 'infinite' },
  objects: [{ id: 'a', x: 0, y: 0, width: 120, height: 80, data: { label: 'A' } }],
})
```

```vue
<LaycraftCanvas :engine="engine">
  <template #object="{ object }">
    {{ object.data.label }}
  </template>
</LaycraftCanvas>
```

Use scoped slots to render content and customize controls. Use the composable to edit geometry and state programmatically. The Rust/Wasm driver initializes on client mount. Wait for `engine.ready.value` before editing, or call `await engine.initialize()` outside component setup. Use `createMemoryDriver` explicitly for synchronous/reference use. `createWasmDriverFactory(source)` accepts an optional Wasm URL, bytes, or compiled module for custom hosting or Node. The engine, driver contract and compiled module (`@ko-kage/laycraft-core/engine.wasm`) live in [`@ko-kage/laycraft-core`](../core/README.md), which is installed as a dependency; its API is re-exported from `@ko-kage/laycraft-vue`. Import `@ko-kage/laycraft-vue/style.css` once.

Use `useLaycraftFonts(files?)` for a font selector with Latin and Japanese system families and application-provided TTF, OTF, WOFF, or WOFF2 files. Store the selected font ID in your slot content data.

See the [repository documentation](https://github.com/ichiken26/Laycraft/tree/main/docs) for the full API.
