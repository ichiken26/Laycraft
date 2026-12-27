import { onBeforeUnmount, onMounted, readonly, shallowRef, useId } from 'vue'

export interface LaycraftFont {
  /** Stable ID to store in application data instead of a generated asset URL. */
  readonly id: string
  readonly label: string
  /** CSS font-family value, including fallback fonts. */
  readonly family: string
  readonly group: 'latin' | 'japanese' | 'custom'
}

/** Map of font file paths to their application-provided URLs. */
export type LaycraftFontFiles = Readonly<Record<string, string>>

const defaults: readonly LaycraftFont[] = [
  { id: 'latin-sans', label: 'Sans-serif (Latin)', family: 'system-ui, Arial, sans-serif', group: 'latin' },
  { id: 'latin-serif', label: 'Serif (Latin)', family: 'Georgia, "Times New Roman", serif', group: 'latin' },
  { id: 'latin-mono', label: 'Monospace (Latin)', family: '"Courier New", monospace', group: 'latin' },
  { id: 'ja-gothic', label: 'ゴシック体 (Gothic)', family: '"Noto Sans JP", "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", Meiryo, sans-serif', group: 'japanese' },
  { id: 'ja-mincho', label: '明朝体 (Mincho)', family: '"Noto Serif JP", "Noto Serif CJK JP", "Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", serif', group: 'japanese' },
]
const defaultFont = defaults[0]!
const fontExtension = /\.(ttf|otf|woff2?)$/i

/** Register file-backed fonts on client mount; the browser loads them on demand. */
export function useLaycraftFonts(files: LaycraftFontFiles = {}) {
  const catalogId = useId()
  const sources = Object.entries(files)
    .filter(([path]) => fontExtension.test(path))
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([path, url]) => {
      const id = 'file:' + path
      // Scope the CSS name to this catalog, independent of asset hashes.
      const name = 'LaycraftFont_' + Array.from(new TextEncoder().encode(catalogId + ':' + id),
        (byte) => byte.toString(16).padStart(2, '0')).join('')
      const filename = path.split(/[/\\]/).pop()!
      const label = filename.replace(fontExtension, '').replace(/[-_]+/g, ' ')
      return { id, name, url, label, path }
    })
  const labels = new Map<string, number>()
  for (const source of sources) labels.set(source.label, (labels.get(source.label) ?? 0) + 1)
  const fonts: readonly LaycraftFont[] = Object.freeze([
    ...defaults,
    ...sources.map(({ id, name, label, path }): LaycraftFont => ({
      id,
      label: (labels.get(label) ?? 0) > 1 ? path : label,
      family: name + ', ' + defaultFont.family,
      group: 'custom',
    })),
  ])
  const byId = new Map(fonts.map(font => [font.id, font]))
  const resolveFont = (id?: string): LaycraftFont => byId.get(id ?? '') ?? defaultFont
  const errors = shallowRef<Record<string, string>>({})
  const registered: FontFace[] = []
  let fontSet: FontFaceSet | undefined
  let active = false
  function recordError(id: string, error: unknown) {
    if (active) errors.value = { ...errors.value, [id]: error instanceof Error ? error.message : String(error) }
  }
  onMounted(() => {
    active = true
    fontSet = document.fonts
    for (const source of sources) {
      try {
        if (!fontSet || typeof FontFace === 'undefined') throw new Error('Font loading is unavailable')
        const face = new FontFace(source.name, 'url(' + JSON.stringify(source.url) + ')')
        fontSet.add(face)
        registered.push(face)
        // Observe loading failures without starting downloads for unused fonts.
        void face.loaded.catch(error => recordError(source.id, error))
      } catch (error) {
        recordError(source.id, error)
      }
    }
  })
  onBeforeUnmount(() => {
    active = false
    for (const face of registered) fontSet?.delete(face)
    registered.length = 0
  })
  return { fonts, defaultFontId: defaultFont.id, resolveFont, errors: readonly(errors) }
}
