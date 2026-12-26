<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { LaycraftCanvas, useLaycraft } from '@ko-kage/laycraft-vue'
import type { LaycraftObject } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

type Content = { text: string; color: string; background: string }
const engine = useLaycraft<Content>({
  world: { mode: 'fixed', width: 540, height: 340, grid: { enabled: true, size: 20 } },
  objects: [{
    id: 'note', x: 100, y: 80, width: 340, height: 160,
    data: { text: 'Double-click to edit', color: '#134e4a', background: '#ccfbf1' },
  }],
})
const editing = ref<string>()
const draft = ref('')
const editor = ref<HTMLTextAreaElement>()
async function edit(object: LaycraftObject<Content>) {
  if (object.locked) return
  editing.value = object.id
  draft.value = object.data.text
  await nextTick()
  editor.value?.focus()
  editor.value?.select()
}
function save(object: LaycraftObject<Content>) {
  if (editing.value !== object.id) return
  engine.updateData(object.id, { ...object.data, text: draft.value })
  editing.value = undefined
}
function setColor(object: LaycraftObject<Content>, event: Event) {
  const color = (event.target as HTMLInputElement).value
  engine.updateData(object.id, { ...object.data, color })
}
</script>

<template>
  <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas"
    style="height: 340px" @object-dblclick="edit">
    <template #object="{ object }">
      <div class="note" :style="{ color: object.data.color, background: object.data.background }">
        <textarea v-if="editing === object.id" ref="editor" v-model="draft" data-laycraft-interactive
          aria-label="Edit text" @blur="save(object)" @keydown.ctrl.enter.stop.prevent="save(object)" />
        <span v-else>{{ object.data.text }}</span>
      </div>
    </template>
    <template #context-menu="{ object }">
      <label class="color-control">Text color
        <input type="color" :value="object.data.color" @input="setColor(object, $event)">
      </label>
    </template>
  </LaycraftCanvas>
</template>

<style scoped>
.note { width: 100%; height: 100%; display: grid; place-items: center; text-align: center; border: 1px solid #0d9488; border-radius: 8px; font-weight: 600; }
textarea { width: 100%; height: 100%; resize: none; padding: 8px; text-align: center; background: transparent; color: inherit; font: inherit; }
.color-control { display: flex; justify-content: space-between; align-items: center; padding: 8px; gap: 12px; }
</style>
