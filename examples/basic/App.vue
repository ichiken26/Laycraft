<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { LaycraftCanvas, useLaycraft, useLaycraftFonts } from '@ko-kage/laycraft-vue'
import type { AssetUploadHandler, LaycraftObject, ObjectInput } from '@ko-kage/laycraft-vue'
import ColorPicker from './ColorPicker.vue'

type TextContent = {
  kind: 'rectangle' | 'text'
  text: string
  fontSize: number
  fontId?: string
  textColor: string
  backgroundColor: string
  borderColor: string
}
type MediaContent = { kind: 'image' | 'video'; src: string; name: string }
type Content = TextContent | MediaContent
const { fonts, defaultFontId, resolveFont, errors: fontErrors } = useLaycraftFonts(
  import.meta.glob<string>('./fonts/**/*.{ttf,otf,woff,woff2,TTF,OTF,WOFF,WOFF2}', {
    eager: true, import: 'default', query: '?url',
  }),
)
const isText = (data: Content): data is TextContent => data.kind === 'rectangle' || data.kind === 'text'
const textContent = (text: string, kind: TextContent['kind'] = 'rectangle'): TextContent => ({
  kind, text, fontSize: 20, fontId: defaultFontId, textColor: '#1e293b', backgroundColor: 'transparent',
  borderColor: kind === 'rectangle' ? '#64748b' : 'transparent',
})
const initial: ObjectInput<Content>[] = [
  { id: 'a', x: 48, y: 64, width: 180, height: 100, data: textContent('A') },
  { id: 'b', x: 320, y: 192, width: 160, height: 120, data: textContent('B') },
]
const engine = useLaycraft<Content>({
  objects: initial,
  world: { mode: 'fixed', width: 800, height: 600, grid: { enabled: true, size: 16, snap: true } },
  viewport: { minZoom: 0.01 },
})
const { ready, error, canUndo, canRedo } = engine
const message = ref('')
const editingId = ref<string>()
const draft = ref('')
const editor = ref<HTMLTextAreaElement>()
const layerLabels = { front: '最前面に移動', forward: '前面に移動', backward: '背面に移動', back: '最背面に移動' }
function add(kind: TextContent['kind'] = 'rectangle') {
  const id = crypto.randomUUID()
  engine.batch(() => {
    engine.add({ id, x: 80, y: 80, width: 160, height: 80,
      data: textContent(kind === 'text' ? 'Text' : 'New object', kind) })
    engine.bringToFront(id)
    engine.select(id)
  })
}
async function edit(object: LaycraftObject<Content>) {
  if (!isText(object.data) || object.locked) return
  editingId.value = object.id
  draft.value = object.data.text
  await nextTick()
  editor.value?.focus()
  editor.value?.select()
}
function finishEdit(commit: boolean) {
  const id = editingId.value
  editingId.value = undefined
  if (!id || !commit) return
  const object = engine.getObject(id)
  if (object && isText(object.data)) engine.updateData(id, { ...object.data, text: draft.value })
}
function styleText(object: LaycraftObject<Content>, patch: Partial<TextContent>) {
  const current = engine.getObject(object.id)
  if (current && !current.locked && isText(current.data))
    engine.updateData(object.id, { ...current.data, ...patch })
}
function setFontSize(object: LaycraftObject<Content>, event: Event) {
  const size = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(size) && size >= 8 && size <= 256) styleText(object, { fontSize: size })
}

// Demo only: local previews. Replace this callback with an authenticated
// application upload and return objects containing the response's URLs.
const urls = new Set<string>()
const upload: AssetUploadHandler<Content> = async (files, point) => {
  message.value = ''
  if (files.some((file) => !/^(image|video)\//.test(file.type) && !file.type.startsWith('text/')))
    throw new Error('画像・動画・テキストファイルを選択してください。')
  return Promise.all(files.map(async (file, index): Promise<ObjectInput<Content>> => {
    let data: Content
    if (file.type.startsWith('text/')) data = textContent(await file.text(), 'text')
    else {
      const src = URL.createObjectURL(file)
      urls.add(src)
      data = { kind: file.type.startsWith('image/') ? 'image' : 'video', src, name: file.name }
    }
    return { id: crypto.randomUUID(), x: point.x + index * 20, y: point.y + index * 20,
      width: 180, height: 120, zIndex: 0, data }
  }))
}
onBeforeUnmount(() => urls.forEach((url) => URL.revokeObjectURL(url)))
</script>

<template>
  <main v-if="ready" class="editor-page">
    <div class="toolbar">
      <button @click="add('rectangle')">Add rectangle</button>
      <button @click="add('text')">Add text</button>
      <button :disabled="!canUndo" @click="engine.undo()">Undo</button>
      <button :disabled="!canRedo" @click="engine.redo()">Redo</button>
      <button @click="engine.viewport.fit()">Fit</button>
    </div>
    <p v-if="message" role="alert" class="error">{{ message }}</p>
    <LaycraftCanvas :engine="engine" :layer-labels="layerLabels" :upload="upload"
      fit-on-resize class="canvas" @object-dblclick="edit" @error="message = String($event)">
      <template #object="{ object }">
        <div v-if="isText(object.data)" class="content" :style="{
          color: object.data.textColor, fontSize: object.data.fontSize + 'px',
          fontFamily: resolveFont(object.data.fontId).family,
          backgroundColor: object.data.backgroundColor, borderColor: object.data.borderColor,
        }">
          <textarea v-if="editingId === object.id" ref="editor" v-model="draft" data-laycraft-interactive
            aria-label="テキスト編集" @blur="finishEdit(true)" @keydown.esc.stop.prevent="finishEdit(false)"
            @keydown.ctrl.enter.stop.prevent="finishEdit(true)" @keydown.meta.enter.stop.prevent="finishEdit(true)" />
          <span v-else>{{ object.data.text }}</span>
        </div>
        <img v-else-if="object.data.kind === 'image'" class="media" :src="object.data.src" :alt="object.data.name" draggable="false" />
        <video v-else class="media" :src="object.data.src" muted preload="metadata" />
      </template>
      <template #context-menu="{ object }">
        <div v-if="isText(object.data) && !object.locked" class="style-menu">
          <label class="font-control">フォント
            <select aria-label="フォント" :value="resolveFont(object.data.fontId).id"
              @change="styleText(object, { fontId: ($event.target as HTMLSelectElement).value })">
              <option v-for="font in fonts" :key="font.id" :value="font.id">{{ font.label }}</option>
            </select>
          </label>
          <p v-if="fontErrors[resolveFont(object.data.fontId).id]" class="font-error" role="alert">フォントを読み込めませんでした。</p>
          <label class="font-size">テキストサイズ
            <input type="number" min="8" max="256" :value="object.data.fontSize" @change="setFontSize(object, $event)" />
          </label>
          <ColorPicker label="テキスト色" :model-value="object.data.textColor" @update:model-value="styleText(object, { textColor: $event })" />
          <ColorPicker label="背景色" transparent :model-value="object.data.backgroundColor" @update:model-value="styleText(object, { backgroundColor: $event })" />
          <ColorPicker label="枠色" transparent :model-value="object.data.borderColor" @update:model-value="styleText(object, { borderColor: $event })" />
        </div>
      </template>
    </LaycraftCanvas>
  </main>
  <p v-else-if="error" role="alert">Engine initialization failed: {{ String(error) }}</p>
  <p v-else>Loading engine…</p>
</template>
<style>
html, body, #app { height: 100%; margin: 0; }
body { font: 14px system-ui, sans-serif; color: #1e293b; }
</style>
<style scoped>
.editor-page { display: flex; flex-direction: column; height: 100%; }
.toolbar { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px; border-bottom: 1px solid #cbd5e1; }
.toolbar button { background: white; border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 11px; color: inherit; cursor: pointer; }
.toolbar button:disabled { opacity: .4; cursor: default; }
.canvas { flex: 1; height: auto; min-height: 0; }
.content { display: grid; place-items: center; width: 100%; height: 100%; border: 1px solid; box-sizing: border-box; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; text-align: center; }
.content span { max-width: 100%; }
.content textarea { width: 100%; height: 100%; padding: 5px; box-sizing: border-box; font: inherit; color: inherit; background: transparent; border: none; resize: none; text-align: center; }
.media { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.style-menu { border-top: 1px solid #cbd5e1; width: 225px; max-width: 100%; box-sizing: border-box; }
.font-size, .font-control { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px; }
.font-control select { flex: 1; min-width: 0; max-width: 150px; color: inherit; font: inherit; }
.font-error { color: #b91c1c; margin: 0 6px 6px; }
.font-size input { width: 65px; font: inherit; }
.error { color: #b91c1c; margin: 5px 10px; }
</style>
