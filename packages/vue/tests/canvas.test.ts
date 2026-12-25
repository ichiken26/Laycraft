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
function pointer(element: Element, type: string, x: number, y: number) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: x,
    clientY: y,
  })
  Object.defineProperty(event, 'pointerId', { value: 1 })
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
  const bytes = Uint8Array.from(readFileSync(resolve(process.cwd(), 'src/generated/laycraft_wasm_bg.wasm'))).buffer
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
    pointer(root, 'pointermove', 50, 60)
    pointer(root, 'pointerup', 50, 60)
    await nextTick()
    expect(objects.value[0]?.x).toBe(40)
    await wrapper.get('.laycraft-canvas').trigger('keydown', { key: 'z', ctrlKey: true })
    expect(objects.value[0]?.x).toBe(10)
  } finally {
    wrapper.unmount()
  }
})
