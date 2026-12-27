<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { LaycraftCanvas, useLaycraft, useLaycraftFonts } from '@ko-kage/laycraft-vue'
import type { LaycraftObject } from '@ko-kage/laycraft-vue'
import '@ko-kage/laycraft-vue/style.css'

type Content = { text: string; color: string; background: string; fontId?: string; fontSize: number }
const { fonts, defaultFontId, resolveFont, errors: fontErrors } = useLaycraftFonts(
  import.meta.glob<string>('../assets/fonts/**/*.{ttf,otf,woff,woff2,TTF,OTF,WOFF,WOFF2}', {
    eager: true, import: 'default', query: '?url',
  }),
)
const engine = useLaycraft<Content>({
  world: { mode: 'fixed', width: 540, height: 340, grid: { enabled: true, size: 20 } },
  objects: [{
    id: 'note', x: 100, y: 80, width: 340, height: 160,
    data: { text: 'Double-click to edit', color: '#134e4a', background: '#ccfbf1', fontId: defaultFontId, fontSize: 20 },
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
  updateContent(object, { text: draft.value })
  editing.value = undefined
}
function updateContent(object: LaycraftObject<Content>, patch: Partial<Content>) {
  const current = engine.getObject(object.id)
  if (current && !current.locked) engine.updateData(object.id, { ...current.data, ...patch })
}
function setFontSize(object: LaycraftObject<Content>, event: Event) {
  const fontSize = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(fontSize) && fontSize >= 8 && fontSize <= 256)
    updateContent(object, { fontSize })
}
</script>

<template>
  <LaycraftCanvas :engine="engine" fit-on-resize class="demo-canvas"
    style="height: 340px" @object-dblclick="edit">
    <template #object="{ object }">
      <div class="note" :style="{
        color: object.data.color, background: object.data.background,
        fontFamily: resolveFont(object.data.fontId).family, fontSize: object.data.fontSize + 'px',
      }">
        <textarea v-if="editing === object.id" ref="editor" v-model="draft" data-laycraft-interactive
          aria-label="Edit text" @blur="save(object)" @keydown.ctrl.enter.stop.prevent="save(object)" />
        <span v-else>{{ object.data.text }}</span>
      </div>
    </template>
    <template #context-menu="{ object }">
      <template v-if="!object.locked">
        <label class="style-control">Font
          <select aria-label="Font" :value="resolveFont(object.data.fontId).id"
            @change="updateContent(object, { fontId: ($event.target as HTMLSelectElement).value })">
            <option v-for="font in fonts" :key="font.id" :value="font.id">{{ font.label }}</option>
          </select>
        </label>
        <p v-if="fontErrors[resolveFont(object.data.fontId).id]" class="font-error" role="alert">Could not load font.</p>
        <label class="style-control">Text size
          <input type="number" min="8" max="256" :value="object.data.fontSize" @change="setFontSize(object, $event)">
        </label>
        <label class="style-control">Text color
          <input type="color" :value="object.data.color" @input="updateContent(object, { color: ($event.target as HTMLInputElement).value })">
        </label>
      </template>
    </template>
  </LaycraftCanvas>
</template>

<style scoped>
.note { width: 100%; height: 100%; display: grid; place-items: center; text-align: center; border: 1px solid #0d9488; border-radius: 8px; font-weight: 600; }
textarea { width: 100%; height: 100%; resize: none; padding: 8px; text-align: center; background: transparent; color: inherit; font: inherit; }
.style-control { display: flex; justify-content: space-between; align-items: center; padding: 7px; gap: 8px; }
.style-control select { max-width: 160px; min-width: 0; flex: 1; font: inherit; color: inherit; background: var(--ui-bg, white); border: 1px solid #94a3b8; border-radius: 3px; padding: 3px; }
.style-control input[type="number"] { width: 65px; border: 1px solid #94a3b8; border-radius: 3px; font: inherit; color: inherit; padding: 3px; }
.font-error { color: #b91c1c; margin: 0 7px; }
</style>
