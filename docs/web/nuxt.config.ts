import { fileURLToPath } from 'node:url'

const core = fileURLToPath(new URL('../../packages/core/dist/', import.meta.url))
const adapter = fileURLToPath(new URL('../../packages/vue/dist/', import.meta.url))

export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  // Preview the exact packages built from this checkout, not an older npm release.
  alias: {
    '@ko-kage/laycraft-vue/style.css': adapter + 'style.css',
    '@ko-kage/laycraft-vue': adapter + 'index.js',
    '@ko-kage/laycraft-core/engine.wasm': core + 'laycraft-engine.wasm',
    '@ko-kage/laycraft-core': core + 'index.js',
  },
  vite: { resolve: { dedupe: ['vue'] } },
  css: ['~/assets/css/main.css', '@ko-kage/laycraft-vue/style.css'],
  devtools: { enabled: false },
  app: {
    head: {
      titleTemplate: '%s · Laycraft',
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      meta: [{ name: 'description', content: 'Laycraft is a content-agnostic 2D editing engine. Explore runnable Vue and Rust/Wasm examples.' }],
    },
  },
  nitro: {
    prerender: {
      crawlLinks: true,
      failOnError: true,
      routes: [
        '/', '/docs/get-started', '/docs/core', '/docs/world', '/docs/transforms',
        '/docs/layers', '/docs/composition', '/docs/content', '/docs/upload', '/docs/scenes', '/docs/api',
      ],
    },
  },
  icon: {
    fallbackToApi: false,
    clientBundle: {
      scan: true,
      icons: [
        'lucide:house', 'lucide:rocket', 'lucide:box', 'lucide:scan',
        'lucide:move', 'lucide:layers', 'lucide:type', 'lucide:layout-template',
        'lucide:upload', 'lucide:save', 'lucide:book-open', 'lucide:github',
        'lucide:play', 'lucide:code', 'lucide:menu', 'lucide:x',
      ],
    },
  },
  compatibilityDate: '2026-12-26',
  fonts: { providers: { google: false, googleicons: false, bunny: false, fontshare: false, adobe: false } },
})
