# @laycraft/vue

Vue 3.5+ adapter for Laycraft. Functional pre-release; not published. Uses Rust/Wasm by default.

```ts
import { LaycraftCanvas, useLaycraft } from '@laycraft/vue'
import '@laycraft/vue/style.css'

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

Use scoped slots to render content and customize controls. Use the composable to edit geometry and state programmatically. The Rust/Wasm driver initializes on client mount. Wait for `engine.ready.value` before editing, or call `await engine.initialize()` outside component setup. Use `createMemoryDriver` explicitly for synchronous/reference use. `createWasmDriverFactory(source)` accepts an optional Wasm URL, bytes, or compiled module for custom hosting or Node. The compiled module is shipped separately as `@laycraft/vue/engine.wasm`. Import `@laycraft/vue/style.css` once.

See the [repository documentation](https://github.com/ichiken26/Laycraft/tree/main/docs) for the full API.
