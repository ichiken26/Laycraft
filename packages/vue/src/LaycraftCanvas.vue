<script setup lang="ts" generic="T = unknown">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import type { CSSProperties } from 'vue'
import LaycraftItem from './LaycraftItem.vue'
import { useLaycraft } from './useLaycraft'
import type { LaycraftEngine } from './useLaycraft'
import { worldRect } from './geometry'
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
} from './types'

const props = withDefaults(
  defineProps<{
    modelValue?: ObjectInput<T>[]
    engine?: LaycraftEngine<T>
    driver?: DriverFactory
    world?: WorldOptions
    viewport?: ViewportOptions
    editable?: boolean
    fitOnResize?: boolean
  }>(),
  { editable: true, fitOnResize: false },
)
const emit = defineEmits<{
  'update:modelValue': [objects: LaycraftObject<T>[]]
  change: [change: ChangeSet]
  'selection-change': [ids: string[]]
  ready: []
  error: [error: unknown]
}>()
defineSlots<{
  object?(props: { object: LaycraftObject<T>; selected: boolean }): unknown
  background?(props: { world: LaycraftEngine<T>['world']['state']['value'] }): unknown
  selection?(props: { object: LaycraftObject<T> }): unknown
  'resize-handle'?(props: { object: LaycraftObject<T>; direction: HandleDirection }): unknown
  'rotate-handle'?(props: { object: LaycraftObject<T> }): unknown
  guide?(props: { guide: Guide }): unknown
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
  backgroundImage: world.value.grid.enabled
    ? 'radial-gradient(circle, var(--lc-grid-color, #b9c0ca) 1px, transparent 1px)'
    : undefined,
  backgroundSize:
    px(world.value.grid.size * viewport.value.zoom) +
    ' ' +
    px(world.value.grid.size * viewport.value.zoom),
  backgroundPosition: px(viewport.value.panX) + ' ' + px(viewport.value.panY),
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
function measure() {
  if (!root.value || !ready.value) return
  const { clientWidth: width, clientHeight: height } = root.value
  if (width <= 0 || height <= 0) return
  if (viewport.value.width !== width || viewport.value.height !== height) {
    finish(undefined, true)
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
function screenPoint(event: PointerEvent | WheelEvent): Point {
  const r = root.value!.getBoundingClientRect()
  return { x: event.clientX - r.left, y: event.clientY - r.top }
}
function point(event: PointerEvent): Point {
  return engine.viewport.screenToWorld(screenPoint(event))
}
type Interaction =
  | { kind: 'transform'; pointer: number }
  | { kind: 'pan'; pointer: number; last: Point }
  | { kind: 'marquee'; pointer: number; start: Point; additive: boolean }
let interaction: Interaction | undefined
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
    interaction ||
    !root.value ||
    ![0, 1].includes(event.button)
  )
    return
  const target = event.target instanceof Element ? event.target : undefined
  const handle = target?.closest<HTMLElement>('[data-laycraft-handle]')
  const id = handle?.dataset.laycraftObject
  root.value.focus({ preventScroll: true })
  if (event.button === 1 || spaceDown) {
    interaction = { kind: 'pan', pointer: event.pointerId, last: screenPoint(event) }
  } else if (handle && id) {
    const direction = handle.dataset.laycraftHandle
    engine.beginTransform({
      kind: direction === 'rotate' ? 'rotate' : 'resize',
      id,
      point: point(event),
      direction: direction === 'rotate' ? undefined : (direction as HandleDirection),
    })
    interaction = { kind: 'transform', pointer: event.pointerId }
  } else {
    const hit = engine.hitTest(point(event))
    const modifier = event.shiftKey || event.ctrlKey || event.metaKey
    if (hit) {
      if (modifier) engine.select(hit, 'toggle')
      else if (!selectedSet.value.has(hit)) engine.select(hit)
      const object = engine.getObject(hit)
      if (!modifier && object && !object.locked) {
        engine.beginTransform({ kind: 'move', id: hit, point: point(event) })
        interaction = { kind: 'transform', pointer: event.pointerId }
      }
    } else {
      if (!modifier) engine.clearSelection()
      const start = screenPoint(event)
      interaction = { kind: 'marquee', pointer: event.pointerId, start, additive: modifier }
      marquee.value = { ...start, width: 0, height: 0 }
    }
  }
  event.preventDefault()
  if (interaction) root.value.setPointerCapture?.(event.pointerId)
}
function pointerMove(event: PointerEvent) {
  if (!interaction || interaction.pointer !== event.pointerId) return
  if (interaction.kind === 'transform') {
    try {
      engine.updateTransform(point(event), {
        preserveAspectRatio: event.shiftKey,
        axisLock: event.shiftKey,
      })
    } catch (error) {
      emit('error', error)
    }
  } else if (interaction.kind === 'pan') {
    const p = screenPoint(event)
    engine.viewport.panBy(p.x - interaction.last.x, p.y - interaction.last.y)
    interaction.last = p
  } else {
    const p = screenPoint(event),
      s = interaction.start
    marquee.value = {
      x: Math.min(s.x, p.x),
      y: Math.min(s.y, p.y),
      width: Math.abs(p.x - s.x),
      height: Math.abs(p.y - s.y),
    }
  }
  event.preventDefault()
}
function finish(event?: PointerEvent, cancel = false) {
  if (!interaction || (event && interaction.pointer !== event.pointerId)) return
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
  if (root.value?.hasPointerCapture?.(active.pointer))
    root.value.releasePointerCapture(active.pointer)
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
    }
  },
)
onBeforeUnmount(() => {
  finish(undefined, true)
  observer?.disconnect()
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
    @pointermove="pointerMove"
    @pointerup="finish($event)"
    @pointercancel="finish($event, true)"
    @lostpointercapture="finish($event, true)"
    @wheel="wheel"
    @keydown="keyboard"
    @keyup.space="spaceDown = false"
    @blur="spaceDown = false"
  >
    <div class="laycraft-world" :style="worldStyle">
      <div class="laycraft-background" :style="backgroundStyle">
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
    </template>
  </div>
</template>
