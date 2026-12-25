<script setup lang="ts">
import { ref } from 'vue'
import { LaycraftCanvas, useLaycraft } from '@laycraft/vue'
import type { ObjectInput } from '@laycraft/vue'

type Content = { label: string; color: string }
const initial: ObjectInput<Content>[] = [
  { id: 'a', x: 48, y: 64, width: 180, height: 100, data: { label: 'A', color: '#dbeafe' } },
  { id: 'b', x: 320, y: 192, width: 160, height: 120, data: { label: 'B', color: '#dcfce7' } },
]
const editable = ref(true)
const engine = useLaycraft<Content>({
  objects: initial,
  world: { mode: 'fixed', width: 800, height: 600, grid: { enabled: true, size: 16, snap: true } },
})
const { ready, error, canUndo, canRedo } = engine
function add() {
  engine.add({
    id: crypto.randomUUID(),
    x: 80,
    y: 80,
    width: 140,
    height: 80,
    data: { label: 'New object', color: '#fef3c7' },
  })
}
</script>

<template>
  <div v-if="ready">
    <button @click="editable = !editable">{{ editable ? 'View' : 'Edit' }}</button>
    <button @click="add()">Add</button>
    <button :disabled="!canUndo" @click="engine.undo()">Undo</button>
    <button :disabled="!canRedo" @click="engine.redo()">Redo</button>
    <button @click="engine.viewport.fit()">Fit</button>
    <LaycraftCanvas :engine="engine" :editable="editable" fit-on-resize style="height: 480px">
      <template #object="{ object }">
        <div :style="{ background: object.data.color }" class="content">
          {{ object.data.label }}
        </div>
      </template>
    </LaycraftCanvas>
  </div>
  <p v-else-if="error" role="alert">Engine initialization failed: {{ String(error) }}</p>
  <p v-else>Loading engine…</p>
</template>
<style scoped>
.content {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border: 1px solid #64748b;
  box-sizing: border-box;
}
</style>
