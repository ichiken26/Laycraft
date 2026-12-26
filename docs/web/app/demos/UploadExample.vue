<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import type { AssetUploadHandler } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

type Content = { src: string; name: string }
const engine = useLaycraft<Content>({
  world: { mode: 'fixed', width: 560, height: 380, grid: { enabled: true, size: 20 } },
})
const urls = new Set<string>()
const error = ref('')
const upload: AssetUploadHandler<Content> = (files, point) => {
  if (files.some(file => !file.type.startsWith('image/'))) {
    throw new Error('Choose image files.')
  }
  return files.map((file, index) => {
    const src = URL.createObjectURL(file)
    urls.add(src)
    return {
      id: crypto.randomUUID(), x: point.x + index * 20, y: point.y + index * 20,
      width: 160, height: 110, data: { src, name: file.name },
    }
  })
}
async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  try {
    const objects = await upload(Array.from(input.files ?? []), { x: 80, y: 80 })
    if (objects?.length) engine.batch(() => objects.forEach(object => engine.add(object)))
    error.value = ''
  } catch (e) { error.value = String(e) }
  input.value = ''
}
onBeforeUnmount(() => urls.forEach(url => URL.revokeObjectURL(url)))
const { ready } = engine
</script>

<template>
  <div>
    <div class="demo-toolbar">
      <label class="demo-file-button">Choose images
        <input type="file" accept="image/*" multiple :disabled="!ready" @change="choose">
      </label>
      <span class="demo-caption">or drop images on the canvas</span>
    </div>
    <p v-if="error" role="alert" class="text-sm text-error mb-2">{{ error }}</p>
    <LaycraftCanvas :engine="engine" :upload="upload" fit-on-resize
      class="demo-canvas" style="height: 340px" @error="error = String($event)">
      <template #object="{ object }">
        <img :src="object.data.src" :alt="object.data.name" draggable="false"
          style="width: 100%; height: 100%; object-fit: contain; pointer-events: none">
      </template>
    </LaycraftCanvas>
  </div>
</template>

<style scoped>
input[type="file"] { font-size: 11px; max-width: 210px; }
</style>
