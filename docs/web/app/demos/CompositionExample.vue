<script setup lang="ts">
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

type Content = {
  title: string
  subtitle?: string
  background: string
  color: string
  size: number
}
const engine = useLaycraft<Content>({
  world: { mode: 'fixed', width: 720, height: 420 },
  objects: [
    { id: 'title', x: 30, y: 26, width: 660, height: 112,
      data: { title: 'Studio board', subtitle: 'A space for ideas', background: '#142d34', color: '#fff', size: 38 } },
    { id: 'note', x: 30, y: 158, width: 310, height: 230, rotation: -3,
      data: { title: 'Start with an idea.', subtitle: 'Move anything. Make it yours.', background: '#fef3c7', color: '#78350f', size: 34 } },
    { id: 'status', x: 365, y: 158, width: 325, height: 100,
      data: { title: 'In progress', subtitle: '03 concepts', background: '#ccfbf1', color: '#134e4a', size: 22 } },
    { id: 'color', x: 365, y: 278, width: 155, height: 110,
      data: { title: '01', subtitle: 'Explore', background: '#bfdbfe', color: '#1e3a8a', size: 32 } },
    { id: 'next', x: 535, y: 278, width: 155, height: 110,
      data: { title: '02', subtitle: 'Create', background: '#e9d5ff', color: '#581c87', size: 32 } },
  ],
})
</script>

<template>
  <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas" style="height: 390px">
    <template #object="{ object }">
      <div class="board-card" :style="{ background: object.data.background, color: object.data.color }">
        <strong :style="{ fontSize: object.data.size + 'px' }">{{ object.data.title }}</strong>
        <span v-if="object.data.subtitle">{{ object.data.subtitle }}</span>
      </div>
    </template>
  </LaycraftCanvas>
</template>

<style scoped>
.board-card {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  justify-content: center; gap: 9px; padding: 18px;
  border-radius: 10px; overflow: hidden; box-sizing: border-box;
  font-family: system-ui, sans-serif;
}
strong { line-height: 1.05; letter-spacing: -.04em; }
span { font-size: 15px; opacity: .85; }
</style>
