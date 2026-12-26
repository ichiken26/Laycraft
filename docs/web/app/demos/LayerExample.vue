<script setup lang="ts">
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const engine = useLaycraft({
  world: { mode: 'fixed', width: 540, height: 360 },
  objects: [
    { id: 'a', x: 65, y: 65, width: 260, height: 160, zIndex: 2, data: { name: 'A', color: '#c4b5fd' } },
    { id: 'b', x: 140, y: 110, width: 260, height: 160, zIndex: 1, data: { name: 'B', color: '#93c5fd' } },
    { id: 'c', x: 215, y: 155, width: 260, height: 160, zIndex: 0, data: { name: 'C', color: '#5eead4' } },
  ],
})
const { ready, objects } = engine
</script>

<template>
  <div>
    <div class="demo-toolbar">
      <button :disabled="!ready" @click="engine.bringToFront('a')">A to front</button>
      <button :disabled="!ready" @click="engine.sendToBack('a')">A to back</button>
      <button :disabled="!ready" @click="engine.bringForward('a')">A forward</button>
      <button :disabled="!ready" @click="engine.sendBackward('a')">A backward</button>
    </div>
    <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas" style="height: 340px">
      <template #object="{ object }">
        <div class="tile" :style="{ background: object.data.color }">{{ object.data.name }} · z{{ object.zIndex }}</div>
      </template>
    </LaycraftCanvas>
    <p class="demo-caption">{{ objects.map(object => object.data.name + ': ' + object.zIndex).join(' · ') }}</p>
  </div>
</template>

<style scoped>
.tile { display: grid; place-items: center; width: 100%; height: 100%; border: 1px solid #64748b; border-radius: 7px; color: #1e293b; font-weight: 650; }
</style>
