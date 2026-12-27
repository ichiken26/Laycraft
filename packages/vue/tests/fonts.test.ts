import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLaycraftFonts } from '../src'

const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts')
afterEach(() => {
  vi.unstubAllGlobals()
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts)
  else Reflect.deleteProperty(document, 'fonts')
})
function mockFontFaces() {
  const fontSet = { add: vi.fn(), delete: vi.fn() }
  Object.defineProperty(document, 'fonts', { configurable: true, value: fontSet })
  const load = vi.fn()
  const constructor = vi.fn(function (this: { loaded: Promise<unknown>; load: typeof load }, _name: string, _src: string) {
    this.loaded = Promise.resolve(this)
    this.load = load
  })
  vi.stubGlobal('FontFace', constructor)
  return { fontSet, constructor, load }
}
describe('useLaycraftFonts', () => {
  it('lists Latin and Japanese system families, falls back for missing IDs, and ignores unsupported files', () => {
    const { constructor } = mockFontFaces()
    const App = defineComponent({
      setup() {
        const catalog = useLaycraftFonts({
          './fonts/Custom.ttf': '/assets/custom-hash.ttf',
          './fonts/sub/Custom.woff2': '/assets/custom2.woff2',
          './fonts/Upper.OTF': '/assets/upper.otf',
          './fonts/Font.woff': '/assets/font.woff',
          './fonts/README.md': '/assets/readme',
        })
        expect(catalog.fonts.filter(f => f.group === 'latin')).toHaveLength(3)
        expect(catalog.fonts.filter(f => f.group === 'japanese')).toHaveLength(2)
        expect(catalog.fonts.filter(f => f.group === 'custom')).toHaveLength(4)
        expect(catalog.resolveFont('missing').id).toBe(catalog.defaultFontId)
        expect(catalog.resolveFont()).toBe(catalog.fonts[0])
        expect(catalog.resolveFont('ja-mincho').family).toContain('Noto Serif JP')
        expect(catalog.resolveFont('file:./fonts/Custom.ttf').label).toBe('./fonts/Custom.ttf')
        expect(catalog.resolveFont('file:./fonts/sub/Custom.woff2').label).toBe('./fonts/sub/Custom.woff2')
        expect(catalog.resolveFont('file:./fonts/Custom.ttf').family).not.toBe(catalog.resolveFont('file:./fonts/sub/Custom.woff2').family)
        return () => h('div')
      },
    })
    // Same label test uses equal filename stems, even when formats differ.
    const wrapper = mount(App)
    expect(constructor).toHaveBeenCalledTimes(4)
    wrapper.unmount()
  })
  it('registers fonts without requesting all downloads, then removes registrations on unmount', () => {
    const { fontSet, constructor, load } = mockFontFaces()
    const App = defineComponent({
      setup() {
        const { resolveFont } = useLaycraftFonts({ './Demo.ttf': '/assets/demo.ttf' })
        return () => h('div', { 'data-family': resolveFont('file:./Demo.ttf').family }, 'Example')
      },
    })
    const wrapper = mount(App)
    const args = constructor.mock.calls[0]!
    expect(args[1]).toBe('url("/assets/demo.ttf")')
    expect(wrapper.attributes('data-family')).toContain(args[0])
    expect(fontSet.add).toHaveBeenCalledTimes(1)
    expect(load).not.toHaveBeenCalled()
    const face = fontSet.add.mock.calls[0]![0]
    wrapper.unmount()
    expect(fontSet.delete).toHaveBeenCalledWith(face)
  })
  it('does not initialize browser fonts when rendering on the server', async () => {
    const { constructor } = mockFontFaces()
    const App = defineComponent({
      setup() {
        const { fonts } = useLaycraftFonts({ './Demo.ttf': '/assets/demo.ttf' })
        return () => h('div', fonts.map(font => font.label).join(', '))
      },
    })
    const html = await renderToString(h(App))
    expect(html).toContain('Demo')
    expect(constructor).not.toHaveBeenCalled()
  })
  it('reports a failed font without breaking the remaining catalog', async () => {
    const { fontSet } = mockFontFaces()
    vi.stubGlobal('FontFace', function (this: { loaded: Promise<unknown> }, name: string, src: string) {
      if (src.includes('broken')) this.loaded = Promise.reject(new Error('Invalid font file'))
      else this.loaded = Promise.resolve(name)
    })
    const App = defineComponent({
      setup() {
        const { fonts, errors } = useLaycraftFonts({ './broken.ttf': '/broken.ttf', './valid.woff2': '/valid.woff2' })
        return () => h('div', { 'data-count': fonts.length }, errors.value['file:./broken.ttf'])
      },
    })
    const wrapper = mount(App)
    await nextTick()
    await nextTick()
    expect(wrapper.text()).toContain('Invalid font file')
    expect(wrapper.attributes('data-count')).toBe('7')
    expect(fontSet.add).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
