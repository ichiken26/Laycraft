<script setup lang="ts">
import { ref } from 'vue'
import { LaycraftCanvas } from '@ko-kage/laycraft-vue'
import type { ObjectInput } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

const objects = ref<ObjectInput<{ label: string; color: string }>[]>([
  { id: 'a', x: 60, y: 60, width: 160, height: 100, data: { label: 'Drag me', color: '#ccfbf1' } },
  { id: 'b', x: 280, y: 125, width: 160, height: 100, rotation: -8, data: { label: 'Resize me', color: '#dbeafe' } },
  { id: 'c', x: 145, y: 245, width: 180, height: 80, data: { label: 'Rotate me', color: '#fef3c7' } },
])
</script>

<template>
  <LaycraftCanvas v-model="objects"
    :world="{ mode: 'fixed', width: 520, height: 380, grid: { enabled: true, size: 20 } }"
    fit-on-resize class="demo-canvas" style="height: 340px">
    <template #object="{ object }">
      <div class="tile" :style="{ background: object.data.color }">
        {{ object.data.label }}
      </div>
    </template>
  </LaycraftCanvas>
</template>

<style scoped>
.tile {
  width: 100%; height: 100%; display: grid; place-items: center;
  border: 1px solid #64748b80; border-radius: 8px; color: #1e293b;
  font-weight: 600;
}
</style>
