# @laycraft/vue

Vue 3.5+ adapter for Laycraft. Preview only; not published.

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

Use scoped slots to render content and customize controls. Use the composable to edit geometry and state programmatically. The default memory driver is provisional; a future Rust/Wasm driver can be injected using the same interface.

See the [repository documentation](https://github.com/ichiken26/Laycraft/tree/main/docs) for the full API.
