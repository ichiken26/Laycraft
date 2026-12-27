<script setup lang="ts" generic="T = unknown">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import type { CSSProperties } from 'vue'
import LaycraftItem from './LaycraftItem.vue'
import { useLaycraft } from './useLaycraft'
import type { LaycraftEngine } from './useLaycraft'
import { worldRect } from '@ko-kage/laycraft-core'
import type {
  ChangeSet,
  DriverFactory,
  Guide,
  HandleDirection,
  LaycraftObject,
  ObjectInput,
  Point,
  Rect,
  ViewportOptions,
  WorldOptions,
} from '@ko-kage/laycraft-core'
import type { AssetUploadHandler } from './types'

const props = withDefaults(
  defineProps<{
    modelValue?: ObjectInput<T>[]
    engine?: LaycraftEngine<T>
    driver?: DriverFactory
    world?: WorldOptions
    viewport?: ViewportOptions
    editable?: boolean
    fitOnResize?: boolean
    upload?: AssetUploadHandler<T>
    layerLabels?: Partial<Record<LayerAction, string>>
  }>(),
  { editable: true, fitOnResize: false },
)
const emit = defineEmits<{
  'update:modelValue': [objects: LaycraftObject<T>[]]
  change: [change: ChangeSet]
  'selection-change': [ids: string[]]
  ready: []
  'object-dblclick': [object: LaycraftObject<T>, event: MouseEvent]
  error: [error: unknown]
}>()
defineSlots<{
  object?(props: { object: LaycraftObject<T>; selected: boolean }): unknown
  background?(props: { world: LaycraftEngine<T>['world']['state']['value'] }): unknown
  selection?(props: { object: LaycraftObject<T> }): unknown
  'resize-handle'?(props: { object: LaycraftObject<T>; direction: HandleDirection }): unknown
  'rotate-handle'?(props: { object: LaycraftObject<T> }): unknown
  guide?(props: { guide: Guide }): unknown
  'context-menu'?(props: { object: LaycraftObject<T>; close: () => void }): unknown
}>()

// Choose a single owner at creation: controlled model or shared engine.
const ownsEngine = !props.engine
const engine =
  props.engine ??
  useLaycraft<T>({
    objects: props.modelValue,
    world: props.world,
    viewport: props.viewport,
    driver: props.driver,
  })
defineExpose({ engine })
const { ready, objects, selectedIds, selectedObjects, guides } = engine
const world = engine.world.state,
  viewport = engine.viewport.state
const root = ref<HTMLElement>()
const directions: HandleDirection[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
const sorted = computed(() => {
  const byId = new Map(objects.value.map((object) => [object.id, object]))
  return engine.renderOrder.value.flatMap((id) => {
    const object = byId.get(id)
    return object ? [object] : []
  })
})
const selectedSet = computed(() => new Set(selectedIds.value))
const singleHandle = computed(
  () => selectedObjects.value.length === 1 && !selectedObjects.value[0]?.locked,
)
const worldBounds = computed(() => worldRect(world.value))
const px = (n: number) => n + 'px'
const worldStyle = computed<CSSProperties>(() => ({
  transform:
    'translate(' +
    px(viewport.value.panX) +
    ', ' +
    px(viewport.value.panY) +
    ') scale(' +
    viewport.value.zoom +
    ')',
  '--lc-handle': px(10 / viewport.value.zoom),
  '--lc-stroke': px(1 / viewport.value.zoom),
  '--lc-rotate-offset': px(22 / viewport.value.zoom),
}))
const backgroundStyle = computed<CSSProperties>(() => {
  const bounds = worldBounds.value
  if (bounds)
    return {
      left: px(bounds.x),
      top: px(bounds.y),
      width: px(bounds.width),
      height: px(bounds.height),
    }
  return {
    left: px(-viewport.value.panX / viewport.value.zoom),
    top: px(-viewport.value.panY / viewport.value.zoom),
    width: px(viewport.value.width / viewport.value.zoom),
    height: px(viewport.value.height / viewport.value.zoom),
  }
})
const rootStyle = computed<CSSProperties>(() => ({
  width: typeof props.viewport?.width === 'number' ? px(props.viewport.width) : undefined,
  height: typeof props.viewport?.height === 'number' ? px(props.viewport.height) : undefined,
}))
const gridStyle = computed<CSSProperties>(() => ({
  backgroundImage: world.value.grid.enabled
    ? 'radial-gradient(circle, var(--lc-grid-color, #b9c0ca) var(--lc-stroke), transparent var(--lc-stroke))'
    : undefined,
  backgroundSize:
    px(world.value.grid.size) + ' ' + px(world.value.grid.size),
  backgroundPosition: px(-(worldBounds.value?.x ?? -viewport.value.panX / viewport.value.zoom) - world.value.grid.size / 2)
    + ' ' + px(-(worldBounds.value?.y ?? -viewport.value.panY / viewport.value.zoom) - world.value.grid.size / 2),
}))
function guideStyle(guide: Guide): CSSProperties {
  const p = engine.viewport.worldToScreen({ x: guide.position, y: guide.position })
  return guide.axis === 'x'
    ? { left: px(p.x), top: '0', bottom: '0', width: '1px' }
    : { top: px(p.y), left: '0', right: '0', height: '1px' }
}
let emitted: LaycraftObject<T>[] | undefined
let pendingModel: ObjectInput<T>[] | undefined
let pendingWorld: WorldOptions | undefined
let pendingViewport: ViewportOptions | undefined
watch(
  () => props.modelValue,
  (next) => {
    if (!ownsEngine || !next || toRaw(next) === emitted) return
    if (ready.value) {
      finish(undefined, true)
      engine.replaceObjects(next)
    } else pendingModel = next
  },
)
watch(
  objects,
  (next) => {
    if (!ownsEngine || (!ready.value && pendingModel)) return
    emitted = next
    emit('update:modelValue', next)
  },
  { flush: 'sync' },
)
watch(
  () => JSON.stringify(props.world),
  () => {
    if (!ownsEngine || !props.world) return
    if (ready.value) {
      finish(undefined, true)
      engine.world.configure(props.world)
    } else pendingWorld = props.world
  },
)
watch(
  () => JSON.stringify(props.viewport),
  () => {
    if (!ownsEngine || !props.viewport) return
    if (ready.value) {
      finish(undefined, true)
      engine.viewport.configure(props.viewport)
    } else pendingViewport = props.viewport
  },
)
watch(
  engine.lastChange,
  (change) => {
    if (change) emit('change', change)
  },
  { flush: 'sync' },
)
watch(
  () => JSON.stringify(selectedIds.value),
  () => emit('selection-change', [...selectedIds.value]),
  { flush: 'sync' },
)
watch(engine.error, (error) => {
  if (error) emit('error', error)
})
let measured = false
let measurePending = false
function measure() {
  if (!root.value || !ready.value) return
  const { clientWidth: width, clientHeight: height } = root.value
  if (width <= 0 || height <= 0) return
  if (viewport.value.width !== width || viewport.value.height !== height) {
    if (interaction) { measurePending = true; return }
    engine.viewport.resize(width, height)
    if (props.fitOnResize) engine.viewport.fit()
  } else if (!measured && props.fitOnResize) engine.viewport.fit()
  measured = true
}
let observer: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    observer = new ResizeObserver(measure)
    observer.observe(root.value)
  }
  measure()
  if (ready.value) emit('ready')
  // Track the gesture before slot handlers and regardless of pointer capture.
  // A browser may release capture while the physical drag is still in progress.
  window.addEventListener('pointermove', pointerMove, true)
  window.addEventListener('pointerup', pointerUp, true)
  window.addEventListener('pointercancel', pointerCancel, true)
  window.addEventListener('blur', windowBlur)
  window.addEventListener('pointerdown', windowPointerDown, true)
})
watch(ready, async (value, old) => {
  if (!value || old) return
  if (ownsEngine && pendingModel) {
    engine.replaceObjects(pendingModel)
    pendingModel = undefined
  }
  if (ownsEngine && pendingWorld) {
    engine.world.configure(pendingWorld)
    pendingWorld = undefined
  }
  if (ownsEngine && pendingViewport) {
    engine.viewport.configure(pendingViewport)
    pendingViewport = undefined
  }
  await nextTick()
  measure()
  emit('ready')
})
function screenPoint(event: MouseEvent): Point {
  const el = root.value!
  const r = el.getBoundingClientRect()
  // DOMRect is in visual pixels; the viewport uses layout/client pixels.
  const sx = el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1
  const sy = el.offsetHeight > 0 && r.height > 0 ? r.height / el.offsetHeight : 1
  return { x: (event.clientX - r.left) / sx - el.clientLeft,
    y: (event.clientY - r.top) / sy - el.clientTop }
}
function point(event: MouseEvent): Point {
  return engine.viewport.screenToWorld(screenPoint(event))
}
type Interaction = { pointer: number; buttonMask: number; last: Point } & (
  | { kind: 'transform' }
  | { kind: 'pan' }
  | { kind: 'marquee'; start: Point; additive: boolean }
)
let interaction: Interaction | undefined
const interactive = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('[data-laycraft-interactive]')
let spaceDown = false
const marquee = shallowRef<Rect>()
const marqueeStyle = computed<CSSProperties>(() =>
  marquee.value
    ? {
        left: px(marquee.value.x),
        top: px(marquee.value.y),
        width: px(marquee.value.width),
        height: px(marquee.value.height),
      }
    : {},
)
function pointerDown(event: PointerEvent) {
  if (
    !ready.value ||
    !props.editable ||
    uploading.value ||
    interaction ||
    !root.value ||
    ![0, 1].includes(event.button) ||
    interactive(event.target)
  )
    return
  closeMenu()
  const start = screenPoint(event)
  const buttonMask = event.button === 1 ? 4 : 1
  const worldPoint = engine.viewport.screenToWorld(start)
  const target = event.target instanceof Element ? event.target : undefined
  const handle = target?.closest<HTMLElement>('[data-laycraft-handle]')
  const id = handle?.dataset.laycraftObject
  root.value.focus({ preventScroll: true })
  if (event.button === 1 || spaceDown) {
    interaction = { kind: 'pan', pointer: event.pointerId, buttonMask, last: start }
  } else if (handle && id) {
    const direction = handle.dataset.laycraftHandle
    engine.beginTransform({
      kind: direction === 'rotate' ? 'rotate' : 'resize',
      id,
      point: worldPoint,
      direction: direction === 'rotate' ? undefined : (direction as HandleDirection),
    })
    interaction = { kind: 'transform', pointer: event.pointerId, buttonMask, last: start }
  } else {
    const hit = engine.hitTest(worldPoint)
    const modifier = event.shiftKey || event.ctrlKey || event.metaKey
    if (hit) {
      if (modifier) engine.select(hit, 'toggle')
      else if (!selectedSet.value.has(hit)) engine.select(hit)
      const object = engine.getObject(hit)
      if (!modifier && object && !object.locked) {
        engine.beginTransform({ kind: 'move', id: hit, point: worldPoint })
        interaction = { kind: 'transform', pointer: event.pointerId, buttonMask, last: start }
      }
    } else {
      if (!modifier) engine.clearSelection()
      interaction = { kind: 'marquee', pointer: event.pointerId, buttonMask, start, last: start, additive: modifier }
      marquee.value = { ...start, width: 0, height: 0 }
    }
  }
  event.preventDefault()
  if (interaction) {
    try { root.value.setPointerCapture?.(event.pointerId) } catch { /* window listeners are the fallback */ }
  }
}
function pointerMove(event: PointerEvent) {
  const active = interaction
  if (!active || active.pointer !== event.pointerId) return
  // Recover from a missing pointerup without treating subsequent hover motion
  // as part of the drag. Cancellation coordinates are not reliable.
  if ((event.pointerType === 'mouse' || event.pointerType === 'pen') &&
      (event.buttons & active.buttonMask) === 0) {
    finish()
    return
  }
  updatePointer(event)
}
function updatePointer(event: PointerEvent) {
  const active = interaction
  if (!active || active.pointer !== event.pointerId) return
  const p = screenPoint(event)
  if (p.x === active.last.x && p.y === active.last.y) return
  if (active.kind === 'transform') {
    try {
      engine.updateTransform(engine.viewport.screenToWorld(p), {
        preserveAspectRatio: event.shiftKey,
        axisLock: event.shiftKey,
      })
    } catch (error) {
      emit('error', error)
    }
  } else if (active.kind === 'pan') {
    engine.viewport.panBy(p.x - active.last.x, p.y - active.last.y)
  } else {
    const s = active.start
    marquee.value = {
      x: Math.min(s.x, p.x),
      y: Math.min(s.y, p.y),
      width: Math.abs(p.x - s.x),
      height: Math.abs(p.y - s.y),
    }
  }
  active.last = p
  event.preventDefault()
}
function finish(event?: PointerEvent, cancel = false) {
  if (!interaction || (event && interaction.pointer !== event.pointerId)) return
  // Fast gestures may deliver only down/up, or an up beyond the last move.
  // Apply the release position synchronously before committing history.
  if (event && !cancel) updatePointer(event)
  const active = interaction
  interaction = undefined
  if (active.kind === 'transform' && ready.value) engine.endTransform(cancel)
  if (
    active.kind === 'marquee' &&
    marquee.value &&
    !cancel &&
    (marquee.value.width > 2 || marquee.value.height > 2)
  ) {
    const r = marquee.value,
      p = engine.viewport.screenToWorld(r)
    engine.selectRect(
      { ...p, width: r.width / viewport.value.zoom, height: r.height / viewport.value.zoom },
      active.additive,
    )
  }
  marquee.value = undefined
  try {
    if (root.value?.hasPointerCapture?.(active.pointer))
      root.value.releasePointerCapture(active.pointer)
  } catch { /* capture may already have been released by the browser */ }
  if (measurePending) {
    measurePending = false
    measure()
  }
}
function pointerUp(event: PointerEvent) { finish(event) }
function pointerCancel(event: PointerEvent) {
  // An interrupted physical gesture is not an explicit request to undo.
  // Keep the last valid preview, ignoring potentially invalid event positions.
  if (interaction?.pointer === event.pointerId) finish()
}
function windowBlur() {
  finish()
  spaceDown = false
}
function windowPointerDown(event: PointerEvent) {
  // A new press from the same pointer proves its previous gesture ended,
  // even if the browser never dispatched its release.
  if (interaction?.pointer === event.pointerId) finish()
  outsideMenu(event)
}
function preventNativeDrag(event: DragEvent) {
  if (props.editable && !interactive(event.target)) event.preventDefault()
}

type LayerAction = 'front' | 'forward' | 'backward' | 'back'
const layerActions: { action: LayerAction; label: string }[] = [
  { action: 'front', label: 'Bring to front' },
  { action: 'forward', label: 'Bring forward' },
  { action: 'backward', label: 'Send backward' },
  { action: 'back', label: 'Send to back' },
]
const menu = shallowRef<{ id: string; point: Point }>()
const menuEl = ref<HTMLElement>()
const menuObject = computed(() => menu.value && engine.getObject(menu.value.id))
const menuStyle = computed(() => ({ left: px(menu.value?.point.x ?? 0), top: px(menu.value?.point.y ?? 0) }))
function closeMenu() { menu.value = undefined }
function closeMenuAndFocus() { closeMenu(); root.value?.focus({ preventScroll: true }) }
function outsideMenu(event: PointerEvent) {
  if (menu.value && event.target instanceof Node && !menuEl.value?.contains(event.target)) closeMenu()
}
function doubleClick(event: MouseEvent) {
  if (!props.editable || !ready.value || interactive(event.target)) return
  const id = engine.hitTest(point(event))
  const object = id && engine.getObject(id)
  if (object && !object.locked) emit('object-dblclick', object, event)
}
async function contextMenu(event: MouseEvent) {
  if (!props.editable || !ready.value || interactive(event.target) || interaction) return
  const id = engine.hitTest(point(event))
  if (!id) { closeMenu(); return }
  event.preventDefault()
  engine.select(id, 'replace', false)
  const p = screenPoint(event)
  menu.value = { id, point: p }
  await nextTick()
  if (!menuEl.value || !root.value || menu.value?.id !== id) return
  const el = menuEl.value
  menu.value = { id, point: {
    x: Math.max(0, Math.min(p.x, root.value.clientWidth - el.offsetWidth)),
    y: Math.max(0, Math.min(p.y, root.value.clientHeight - el.offsetHeight)),
  } }
  el.focus({ preventScroll: true })
}
function changeLayer(action: LayerAction) {
  const id = menu.value?.id
  if (!id) return
  try {
    const actions = { front: engine.bringToFront, forward: engine.bringForward,
      backward: engine.sendBackward, back: engine.sendToBack }
    actions[action](id)
  } catch (error) { emit('error', error) }
  closeMenuAndFocus()
}
watch(menuObject, (object) => { if (!object) closeMenu() })

const draggingFiles = ref(false)
const uploading = ref(false)
let mounted = true
function hasFiles(event: DragEvent) {
  return event.dataTransfer?.types.includes('Files') || !!event.dataTransfer?.files.length
}
function dragOver(event: DragEvent) {
  if (!props.editable || !props.upload || !hasFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = uploading.value ? 'none' : 'copy'
  draggingFiles.value = !uploading.value
}
function dragLeave(event: DragEvent) {
  if (!(event.relatedTarget instanceof Node) || !root.value?.contains(event.relatedTarget))
    draggingFiles.value = false
}
async function drop(event: DragEvent) {
  if (!props.editable || !props.upload || !hasFiles(event)) return
  event.preventDefault()
  draggingFiles.value = false
  if (!ready.value || uploading.value || interaction) return
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (!files.length) return
  closeMenu()
  uploading.value = true
  try {
    const inputs = await props.upload(files, point(event))
    if (mounted && ready.value && inputs?.length) {
      engine.batch(() => inputs.forEach((input) => engine.add(input)))
    }
  } catch (error) {
    if (mounted) emit('error', error)
  } finally { uploading.value = false }
}
function wheel(event: WheelEvent) {
  if (!props.editable || !ready.value || interaction || (!event.ctrlKey && !event.metaKey)) return
  event.preventDefault()
  engine.viewport.setZoom(viewport.value.zoom * Math.exp(-event.deltaY * 0.002), screenPoint(event))
}
let clipboard: LaycraftObject<T>[] = []
let pasteSequence = 0
function keyboard(event: KeyboardEvent) {
  if (!props.editable || !ready.value || event.target !== root.value) return
  if (event.code === 'Space') {
    spaceDown = true
    event.preventDefault()
    return
  }
  if (event.key === 'Escape') {
    finish(undefined, true)
    engine.clearSelection()
    return
  }
  if (interaction) return
  const modifier = event.ctrlKey || event.metaKey,
    key = event.key.toLowerCase()
  const ids = selectedObjects.value.filter((o) => !o.locked).map((o) => o.id)
  const actions: Record<string, () => void> = {
    a: () => engine.selectAll(),
    z: () => (event.shiftKey ? engine.redo() : engine.undo()),
    y: () => engine.redo(),
    c: () => {
      clipboard = selectedObjects.value.map((o) => ({ ...o }))
    },
    x: () => {
      clipboard = selectedObjects.value.filter((o) => !o.locked).map((o) => ({ ...o }))
      engine.batch(() => ids.forEach((id) => engine.remove(id)))
    },
    v: () => {
      const added: string[] = []
      engine.batch(() =>
        clipboard.forEach((o) =>
          added.push(
            engine.add({
              ...o,
              id: 'paste-' + (globalThis.crypto?.randomUUID?.() ?? ++pasteSequence),
              x: o.x + 16,
              y: o.y + 16,
              groupId: undefined,
              locked: false,
            }),
          ),
        ),
      )
      engine.selectMultiple(added)
    },
    d: () => engine.batch(() => ids.forEach((id) => engine.duplicate(id))),
  }
  if (modifier && actions[key]) {
    event.preventDefault()
    actions[key]()
    return
  }
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault()
    engine.batch(() => ids.forEach((id) => engine.remove(id)))
    return
  }
  const step = event.shiftKey ? 10 : 1
  const arrows: Record<string, Point> = {
    arrowleft: { x: -step, y: 0 },
    arrowright: { x: step, y: 0 },
    arrowup: { x: 0, y: -step },
    arrowdown: { x: 0, y: step },
  }
  if (arrows[key]) {
    const delta = arrows[key]
    event.preventDefault()
    engine.batch(() => ids.forEach((id) => engine.translate(id, delta!)), { snap: false })
  }
}
watch(
  () => props.editable,
  (value) => {
    if (!value) {
      finish(undefined, true)
      spaceDown = false
      closeMenu()
      draggingFiles.value = false
    }
  },
)
onBeforeUnmount(() => {
  mounted = false
  finish(undefined, true)
  observer?.disconnect()
  window.removeEventListener('pointermove', pointerMove, true)
  window.removeEventListener('pointerup', pointerUp, true)
  window.removeEventListener('pointercancel', pointerCancel, true)
  window.removeEventListener('blur', windowBlur)
  window.removeEventListener('pointerdown', windowPointerDown, true)
})
</script>

<template>
  <div
    ref="root"
    class="laycraft-canvas"
    :class="{ 'laycraft-editable': editable }"
    :style="rootStyle"
    :tabindex="editable ? 0 : undefined"
    :aria-label="editable ? '2D editing canvas' : '2D canvas'"
    @pointerdown="pointerDown"
    @dblclick="doubleClick"
    @contextmenu="contextMenu"
    @dragstart="preventNativeDrag"
    @dragover="dragOver"
    @dragleave="dragLeave"
    @drop="drop"
    @wheel="wheel"
    @keydown="keyboard"
    @keyup.space="spaceDown = false"
    @blur="spaceDown = false"
  >
    <div class="laycraft-world" :style="worldStyle">
      <div class="laycraft-background" :class="{ 'laycraft-fixed-background': world.mode === 'fixed' }" :style="[backgroundStyle, gridStyle]">
        <slot name="background" :world="world" />
      </div>
      <LaycraftItem
        v-for="(object, index) in sorted"
        :key="object.id"
        :object="object"
        :style="{ zIndex: index + 1 }"
        :selected="selectedSet.has(object.id)"
      >
        <template #default="scope"><slot name="object" v-bind="scope" /></template>
        <template #overlay>
          <div v-if="editable && selectedSet.has(object.id)" class="laycraft-selection">
            <slot name="selection" :object="object"
              ><div class="laycraft-selection-outline"
            /></slot>
            <template v-if="singleHandle">
              <button
                v-for="direction in directions"
                :key="direction"
                type="button"
                class="laycraft-handle"
                :class="'laycraft-handle-' + direction"
                :aria-label="'Resize ' + direction"
                :data-laycraft-object="object.id"
                :data-laycraft-handle="direction"
                tabindex="-1"
              >
                <slot name="resize-handle" :object="object" :direction="direction"
                  ><span class="laycraft-handle-default"
                /></slot>
              </button>
              <button
                type="button"
                class="laycraft-handle laycraft-rotate-handle"
                aria-label="Rotate"
                data-laycraft-handle="rotate"
                :data-laycraft-object="object.id"
                tabindex="-1"
              >
                <slot name="rotate-handle" :object="object"
                  ><span class="laycraft-handle-default laycraft-rotate-default"
                /></slot>
              </button>
            </template>
          </div>
        </template>
      </LaycraftItem>
    </div>
    <template v-if="editable">
      <div
        v-for="(guide, index) in guides"
        :key="index"
        class="laycraft-guide"
        :style="guideStyle(guide)"
      >
        <slot name="guide" :guide="guide"><div class="laycraft-guide-default" /></slot>
      </div>
      <div v-if="marquee" class="laycraft-marquee" :style="marqueeStyle" />
      <div v-if="draggingFiles || uploading" class="laycraft-drop-overlay" role="status">
        {{ uploading ? 'Uploading…' : 'Drop files here' }}
      </div>
      <div v-if="menu && menuObject" ref="menuEl" class="laycraft-context-menu"
        :style="menuStyle" data-laycraft-interactive tabindex="-1"
        aria-label="Object options" @contextmenu.prevent @keydown.esc.stop="closeMenuAndFocus">
        <button v-for="item in layerActions" :key="item.action" type="button"
          class="laycraft-menu-action" @click="changeLayer(item.action)">
          {{ layerLabels?.[item.action] ?? item.label }}
        </button>
        <slot name="context-menu" :object="menuObject" :close="closeMenu" />
      </div>
    </template>
  </div>
</template>
