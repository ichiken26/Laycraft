<script setup lang="ts">
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const engine = useLaycraft({
  world: { mode: 'fixed', width: 600, height: 360 },
  objects: [{ id: 'card', x: 140, y: 100, width: 180, height: 100, data: 'Transform me' }],
})
const { ready, canUndo, canRedo, objects } = engine
</script>

<template>
  <div>
    <div class="demo-toolbar">
      <button :disabled="!ready" @click="engine.translate('card', { x: 30, y: 0 })">Move +30</button>
      <button :disabled="!ready" @click="engine.rotateBy('card', 15)">Rotate +15°</button>
      <button :disabled="!ready" @click="engine.resize('card', { width: 230, height: 130 })">Resize</button>
      <button :disabled="!canUndo" @click="engine.undo()">Undo</button>
      <button :disabled="!canRedo" @click="engine.redo()">Redo</button>
    </div>
    <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas" style="height: 340px">
      <template #object="{ object }">
        <div class="tile">{{ object.data }}</div>
      </template>
    </LaycraftCanvas>
    <p v-if="objects[0]" class="demo-caption">
      x: {{ Math.round(objects[0].x) }} · y: {{ Math.round(objects[0].y) }} · rotation: {{ Math.round(objects[0].rotation) }}°
    </p>
  </div>
</template>

<style scoped>
.tile { width: 100%; height: 100%; display: grid; place-items: center; background: #ccfbf1; color: #115e59; border: 1px solid #14b8a6; border-radius: 6px; font-weight: 600; }
</style>
