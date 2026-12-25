import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: './',
  plugins: [
    vue(),
    {
      name: 'laycraft-external-wasm',
      enforce: 'pre',
      transform(code, id) {
        if (!id.replaceAll('\\', '/').endsWith('/generated/laycraft_wasm.js')) return
        // Keep the generated Wasm asset separate in Vite library mode, which
        // otherwise inlines it into a large JavaScript data URL.
        const original = "new URL('laycraft_wasm_bg.wasm', import.meta.url)"
        if (!code.includes(original)) throw Error('Unexpected wasm-bindgen loader format')
        return code.replace(original, "new URL('laycraft_wasm_bg.wasm?no-inline', import.meta.url)")
      },
    },
  ],
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'style' },
    rollupOptions: {
      external: ['vue'],
      output: { assetFileNames: (asset) => asset.names.some((name) => name.endsWith('.wasm')) ? 'laycraft-engine.wasm' : '[name][extname]' },
    },
  },
  test: { environment: 'jsdom' },
})
