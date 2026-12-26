<script setup lang="ts">
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const engine = useLaycraft({
  world: { mode: 'fixed', width: 700, height: 420, grid: { enabled: true, size: 20, snap: true } },
  viewport: { minZoom: 0.1, maxZoom: 4 },
  objects: [
    { id: 'a', x: 60, y: 60, width: 180, height: 90, data: 'World (60, 60)' },
    { id: 'b', x: 400, y: 260, width: 200, height: 100, data: 'Move to an edge' },
  ],
})
const { ready } = engine
const viewport = engine.viewport.state
</script>

<template>
  <div>
    <div class="demo-toolbar">
      <button :disabled="!ready" @click="engine.viewport.zoomOut()">−</button>
      <button :disabled="!ready" @click="engine.viewport.zoomIn()">+</button>
      <button :disabled="!ready" @click="engine.viewport.fit()">Fit</button>
      <button :disabled="!ready" @click="engine.viewport.panBy(50, 0)">Pan right</button>
      <span class="demo-caption">{{ Math.round(viewport.zoom * 100) }}%</span>
    </div>
    <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas" style="height: 340px">
      <template #object="{ object }">
        <div class="tile">{{ object.data }}</div>
      </template>
    </LaycraftCanvas>
  </div>
</template>

<style scoped>
.tile { display: grid; place-items: center; width: 100%; height: 100%; background: #dbeafe; color: #1e3a5f; border: 1px solid #93c5fd; border-radius: 5px; }
</style>
