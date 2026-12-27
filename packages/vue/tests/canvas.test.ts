import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import type { Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import { LaycraftCanvas, createMemoryDriver, useLaycraft } from '../src'
import type { LaycraftObject } from '../src'

type Content = { label: string }
// Runtime mounting uses h(); generic slot inference is separately checked in the SFC example.
const Canvas = LaycraftCanvas as unknown as Component
const obj: LaycraftObject<Content> = {
  id: 'a',
  x: 10,
  y: 20,
  width: 40,
  height: 30,
  rotation: 0,
  zIndex: 0,
  locked: false,
  visible: true,
  data: { label: 'Free content' },
}
function pointer(element: Element, type: string, x: number, y: number, buttons = type === 'pointerdown' || type === 'pointermove' ? 1 : 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons,
    clientX: x,
    clientY: y,
  })
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } })
  element.dispatchEvent(event)
}
describe('Vue canvas', () => {
  it('renders arbitrary slot content and responds to an external engine', async () => {
    const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
    const App = defineComponent({
      setup: () => () =>
        h(
          Canvas,
          { engine },
          {
            object: ({ object }: { object: LaycraftObject<Content> }) =>
              h('article', object.data.label),
            selection: () => h('div', { class: 'custom-selection' }),
            'resize-handle': () => h('span', { class: 'custom-handle' }),
          },
        ),
    })
    const wrapper = mount(App)
    expect(wrapper.get('article').text()).toBe('Free content')
    engine.select('a')
    await nextTick()
    expect(wrapper.find('.custom-selection').exists()).toBe(true)
    expect(wrapper.findAll('.custom-handle')).toHaveLength(8)
    engine.moveTo('a', { x: 77, y: 66 })
    await nextTick()
    expect(wrapper.get('.laycraft-item').attributes('style')).toContain('left: 77px')
    wrapper.unmount()
  })
  it('commits a pointer drag and cancels edit mode without affecting content', async () => {
    const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
    const editing = ref(true)
    const App = defineComponent({
      setup: () => () =>
        h(
          Canvas,
          { engine, editable: editing.value },
          {
            object: ({ object }: { object: LaycraftObject<Content> }) =>
              h('span', object.data.label),
          },
        ),
    })
    const wrapper = mount(App, { attachTo: document.body })
    const root = wrapper.get('.laycraft-canvas').element
    pointer(root, 'pointerdown', 20, 30)
    pointer(root, 'pointermove', 50, 60)
    pointer(root, 'pointerup', 50, 60)
    expect(engine.getObject('a')).toMatchObject({ x: 40, y: 50 })
    expect(engine.canUndo.value).toBe(true)
    pointer(root, 'pointerdown', 50, 60)
    pointer(root, 'pointermove', 70, 80)
    editing.value = false
    await nextTick()
    expect(engine.getObject('a')).toMatchObject({ x: 40, y: 50 })
    pointer(root, 'pointerdown', 50, 60)
    pointer(root, 'pointermove', 100, 100)
    pointer(root, 'pointerup', 100, 100)
    expect(engine.getObject('a')).toMatchObject({ x: 40, y: 50 })
    wrapper.unmount()
  })
  it('synchronizes v-model without clearing undo on emitted updates', async () => {
    const objects = ref([obj])
    const App = defineComponent({
      setup: () => () =>
        h(
          Canvas,
          {
            modelValue: objects.value,
            driver: createMemoryDriver,
            'onUpdate:modelValue': (value: LaycraftObject<Content>[]) => {
              objects.value = value
            },
          },
          { object: ({ object }: { object: LaycraftObject<Content> }) => object.data.label },
        ),
    })
    const wrapper = mount(App, { attachTo: document.body })
    const root = wrapper.get('.laycraft-canvas').element
    pointer(root, 'pointerdown', 20, 30)
    pointer(root, 'pointermove', 50, 60)
    pointer(root, 'pointerup', 50, 60)
    await nextTick()
    expect(objects.value[0]?.x).toBe(40)
    await wrapper.get('.laycraft-canvas').trigger('keydown', { key: 'z', ctrlKey: true })
    expect(objects.value[0]?.x).toBe(10)
    objects.value = [{ ...obj, x: 90 }]
    await nextTick()
    expect(wrapper.get('.laycraft-item').attributes('style')).toContain('left: 90px')
    wrapper.unmount()
  })
  it('does not initialize a custom driver during SSR', async () => {
    const driver = vi.fn(createMemoryDriver)
    const App = defineComponent({
      setup: () => () =>
        h(
          Canvas,
          { driver, modelValue: [obj] },
          {
            object: ({ object }: { object: LaycraftObject<Content> }) =>
              h('span', object.data.label),
          },
        ),
    })
    const html = await renderToString(h(App))
    expect(html).toContain('Free content')
    expect(driver).not.toHaveBeenCalled()
  })
})

it('renders and edits a native Wasm controlled canvas after async initialization', async () => {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  const { createWasmDriverFactory } = await import('../src')
  const bytes = Uint8Array.from(readFileSync(resolve(import.meta.dirname, '../../core/src/generated/laycraft_wasm_bg.wasm'))).buffer
  const objects = ref([obj])
  const App = defineComponent({
    setup: () => () => h(Canvas, {
      driver: createWasmDriverFactory(bytes),
      modelValue: objects.value,
      'onUpdate:modelValue': (value: LaycraftObject<Content>[]) => { objects.value = value },
    }, { object: ({ object }: { object: LaycraftObject<Content> }) => object.data.label }),
  })
  const wrapper = mount(App, { attachTo: document.body })
  try {
    await vi.waitFor(() => expect(wrapper.findComponent(Canvas).emitted('ready')).toBeTruthy())
    const root = wrapper.get('.laycraft-canvas').element
    pointer(root, 'pointerdown', 20, 30)
    pointer(root, 'pointerup', 50, 60)
    await nextTick()
    expect(objects.value[0]?.x).toBe(40)
    await wrapper.get('.laycraft-canvas').trigger('keydown', { key: 'z', ctrlKey: true })
    expect(objects.value[0]?.x).toBe(10)
  } finally {
    wrapper.unmount()
  }
})

it('commits a release-only drag and the final release beyond the last move', async () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, { props: { engine }, attachTo: document.body })
  const root = wrapper.get('.laycraft-canvas').element
  pointer(root, 'pointerdown', 20, 30)
  pointer(root, 'pointerup', 200, 230)
  expect(engine.getObject('a')).toMatchObject({ x: 190, y: 220 })
  engine.undo()
  pointer(root, 'pointerdown', 20, 30)
  pointer(root, 'pointermove', 40, 50)
  pointer(root, 'pointerup', 80, 90)
  expect(engine.getObject('a')).toMatchObject({ x: 70, y: 80 })
  wrapper.unmount()
})

it('uses layout coordinates over the entire scaled, bordered fixed world', () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj],
    world: { mode: 'fixed', width: 400, height: 300 },
    viewport: { width: 400, height: 300 } })
  const wrapper = mount(Canvas, { props: { engine }, attachTo: document.body })
  const el = wrapper.get('.laycraft-canvas').element as HTMLElement
  Object.defineProperties(el, {
    offsetWidth: { value: 404 }, offsetHeight: { value: 304 },
    clientLeft: { value: 2 }, clientTop: { value: 2 },
  })
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 100, y: 50, left: 100, top: 50, right: 908, bottom: 658, width: 808, height: 608,
    toJSON() { return {} },
  })
  pointer(el, 'pointerdown', 144, 114)
  pointer(el, 'pointerup', 844, 614)
  expect(engine.getObject('a')).toMatchObject({ x: 360, y: 270 })
  // Hit the object at the very bottom-right boundary after moving.
  pointer(el, 'pointerdown', 844, 614)
  pointer(el, 'pointerup', 144, 114)
  expect(engine.getObject('a')).toMatchObject({ x: 10, y: 20 })
  wrapper.unmount()
})

it('exposes double-click and context menu, leaving slot input events alone', async () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj, { ...obj, id: 'b' }] })
  const edit = vi.fn()
  const wrapper = mount(Canvas, {
    props: { engine, 'onObject-dblclick': edit },
    slots: { object: () => h('input', { 'data-laycraft-interactive': '' }),
      'context-menu': () => h('span', 'Custom option') },
    attachTo: document.body,
  })
  const root = wrapper.get('.laycraft-canvas')
  await root.trigger('dblclick', { clientX: 20, clientY: 30 })
  expect(edit.mock.calls[0]?.[0]).toMatchObject({ id: 'b' })
  await wrapper.get('input').trigger('dblclick', { clientX: 20, clientY: 30 })
  expect(edit).toHaveBeenCalledTimes(1)
  await root.trigger('contextmenu', { clientX: 20, clientY: 30, button: 2 })
  expect(wrapper.get('.laycraft-context-menu').text()).toContain('Custom option')
  await wrapper.get('.laycraft-context-menu button:last-of-type').trigger('click')
  expect(engine.getObject('b')?.zIndex).toBe(1)
  expect(engine.hitTest({ x: 20, y: 30 })).toBe('a')
  expect(wrapper.find('.laycraft-context-menu').exists()).toBe(false)
  wrapper.unmount()
})

it('passes dropped files and transformed world coordinates to the application upload handler', async () => {
  const engine = useLaycraft({ driver: createMemoryDriver, viewport: { zoom: 2, panX: 100, panY: 40 } })
  const file = new File(['hello'], 'x.txt', { type: 'text/plain' })
  const upload = vi.fn(async (_files: File[], p: { x: number; y: number }) => [{ ...obj, ...p }])
  const wrapper = mount(Canvas, { props: { engine, upload }, attachTo: document.body })
  const event = new MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 140, clientY: 100 })
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [file] } })
  wrapper.get('.laycraft-canvas').element.dispatchEvent(event)
  await vi.waitFor(() => expect(engine.getObject('a')).toMatchObject({ x: 20, y: 30 }))
  expect(upload).toHaveBeenCalledWith([file], { x: 20, y: 30 })
  expect(event.defaultPrevented).toBe(true)
  expect(engine.canUndo.value).toBe(true)
  wrapper.unmount()
})

it('commits a pointer release outside the editor when pointer capture is unavailable', () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, { props: { engine }, attachTo: document.body })
  pointer(wrapper.get('.laycraft-canvas').element, 'pointerdown', 20, 30)
  pointer(document.body, 'pointerup', 300, 400)
  expect(engine.getObject('a')).toMatchObject({ x: 290, y: 390 })
  wrapper.unmount()
})


it.each([0, 1])('continues a fast drag after losing capture (buttons=%s), including a release outside the canvas', (buttons) => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, { props: { engine }, attachTo: document.body })
  try {
    const root = wrapper.get('.laycraft-canvas').element
    pointer(root, 'pointerdown', 20, 30)
    pointer(root, 'pointermove', 50, 60)
    pointer(root, 'lostpointercapture', 0, 0, buttons)
    pointer(document.body, 'pointermove', 80, 90)
    pointer(document.body, 'pointerup', 300, 400)
    expect(engine.getObject('a')).toMatchObject({ x: 290, y: 390 })
    engine.undo()
    expect(engine.getObject('a')).toMatchObject({ x: 10, y: 20 })
  } finally { wrapper.unmount() }
})

it.each(['pointercancel', 'blur', 'missing-release'])('commits the last accepted drag position after %s', (type) => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, { props: { engine }, attachTo: document.body })
  try {
    const root = wrapper.get('.laycraft-canvas').element
    pointer(root, 'pointerdown', 20, 30)
    pointer(root, 'pointermove', 150, 180)
    if (type === 'blur') window.dispatchEvent(new Event('blur'))
    else if (type === 'missing-release') pointer(document.body, 'pointermove', 900, 900, 0)
    else pointer(root, 'pointercancel', 0, 0)
    expect(engine.getObject('a')).toMatchObject({ x: 140, y: 170 })
    expect(engine.canUndo.value).toBe(true)
    // The next gesture starts normally; interruption must not leave a lock.
    pointer(root, 'pointerdown', 150, 180)
    pointer(root, 'pointerup', 170, 200)
    expect(engine.getObject('a')).toMatchObject({ x: 160, y: 190 })
    engine.undo()
    expect(engine.getObject('a')).toMatchObject({ x: 140, y: 170 })
    engine.undo()
    expect(engine.getObject('a')).toMatchObject({ x: 10, y: 20 })
  } finally { wrapper.unmount() }
})

it('commits a fast drag even if slot content stops pointer event propagation', () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, {
    props: { engine },
    slots: { object: () => h('span', {
      onPointermove: (event: Event) => event.stopPropagation(),
      onPointerup: (event: Event) => event.stopPropagation(),
    }, 'Custom content') },
    attachTo: document.body,
  })
  try {
    const target = wrapper.get('.laycraft-content span').element
    pointer(target, 'pointerdown', 20, 30)
    pointer(target, 'pointermove', 60, 70)
    pointer(target, 'pointerup', 200, 230)
    expect(engine.getObject('a')).toMatchObject({ x: 190, y: 220 })
  } finally { wrapper.unmount() }
})


it('prevents native image dragging but preserves explicit interactive slot content', () => {
  const engine = useLaycraft({ driver: createMemoryDriver, objects: [obj] })
  const wrapper = mount(Canvas, {
    props: { engine },
    slots: { object: () => h('div', [
      h('img', { src: '/example.png' }),
      h('a', { href: '#', 'data-laycraft-interactive': '' }, 'Link'),
    ]) },
    attachTo: document.body,
  })
  try {
    const drag = () => new Event('dragstart', { bubbles: true, cancelable: true })
    const imageDrag = drag()
    const linkDrag = drag()
    wrapper.get('img').element.dispatchEvent(imageDrag)
    wrapper.get('a').element.dispatchEvent(linkDrag)
    expect(imageDrag.defaultPrevented).toBe(true)
    expect(linkDrag.defaultPrevented).toBe(false)
  } finally { wrapper.unmount() }
})
