<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, shallowRef, ref } from 'vue'
import type { DriverSnapshot } from '@ko-kage/laycraft-core'
import { createScene } from './core-example'

const snapshot = shallowRef<DriverSnapshot>()
const error = ref('')
let scene: Awaited<ReturnType<typeof createScene>> | undefined
let disposed = false
onMounted(async () => {
  try {
    const next = await createScene()
    if (disposed) { next.dispose(); return }
    scene = next
    snapshot.value = scene.snapshot()
  } catch (e) { error.value = String(e) }
})
onBeforeUnmount(() => { disposed = true; scene?.dispose() })
function run(action: 'move' | 'rotate' | 'undo') {
  if (!scene) return
  scene[action]()
  snapshot.value = scene.snapshot()
}
const objects = computed(() => snapshot.value?.objects ?? [])
</script>
<template>
  <div>
    <div class="demo-toolbar">
      <button :disabled="!snapshot" @click="run('move')">Move A +30</button>
      <button :disabled="!snapshot" @click="run('rotate')">Rotate A +15°</button>
      <button :disabled="!snapshot?.canUndo" @click="run('undo')">Undo</button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
    <svg viewBox="0 0 500 300" xmlns="http://www.w3.org/2000/svg" class="core-world" role="img" aria-label="Core geometry preview">
      <rect v-for="object in objects" :key="object.id" :x="object.x" :y="object.y" :width="object.width" :height="object.height"
        :transform="`rotate(${object.rotation} ${object.x + object.width / 2} ${object.y + object.height / 2})`"
        :fill="object.id === 'a' ? '#99f6e4' : '#bfdbfe'" stroke="#475569" rx="5" />
      <text v-for="object in objects" :key="object.id + '-text'" :x="object.x + object.width / 2" :y="object.y + object.height / 2"
        :transform="`rotate(${object.rotation} ${object.x + object.width / 2} ${object.y + object.height / 2})`"
        fill="#1e293b" text-anchor="middle" dominant-baseline="middle">{{ object.id.toUpperCase() }}</text>
    </svg>
    <p v-if="objects[0]" class="demo-caption">A · x: {{ objects[0].x }} · y: {{ objects[0].y }} · rotation: {{ objects[0].rotation }}°</p>
  </div>
</template>
<style scoped>
.core-world { width: 100%; height: 340px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; }
</style>
