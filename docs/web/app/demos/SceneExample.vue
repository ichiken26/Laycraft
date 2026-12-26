<script setup lang="ts">
import { ref } from 'vue'
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const engine = useLaycraft({
  world: { mode: 'fixed', width: 520, height: 340 },
  objects: [
    { id: 'a', x: 60, y: 60, width: 160, height: 100, data: 'Save my position' },
    { id: 'b', x: 280, y: 150, width: 160, height: 100, data: 'Restore it' },
  ],
})
const { ready } = engine
const json = ref('')
const error = ref('')
function save() { json.value = engine.exportJSON(); error.value = '' }
function restore() {
  try { engine.importJSON(json.value); error.value = '' }
  catch (e) { error.value = String(e) }
}
</script>

<template>
  <div>
    <div class="demo-toolbar">
      <button :disabled="!ready" @click="save">Export JSON</button>
      <button :disabled="!ready || !json" @click="restore">Import JSON</button>
    </div>
    <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas" style="height: 340px">
      <template #object="{ object }">
        <div class="tile">{{ object.data }}</div>
      </template>
    </LaycraftCanvas>
    <textarea v-model="json" class="demo-json mt-3" aria-label="Scene JSON" placeholder="Export a scene or paste its JSON here." />
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
  </div>
</template>

<style scoped>
.tile { width: 100%; height: 100%; display: grid; place-items: center; border: 1px solid #6366f1; border-radius: 5px; background: #e0e7ff; color: #3730a3; }
</style>
