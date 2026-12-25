import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'style' },
    rollupOptions: {
      // The engine (including its Wasm asset) ships in @ko-kage/laycraft-core.
      external: ['vue', /^@ko-kage\/laycraft-core(\/.*)?$/],
      output: { assetFileNames: '[name][extname]' },
    },
  },
  test: {
    environment: 'jsdom',
    // Test against live core sources; the build keeps the import external.
    alias: { '@ko-kage/laycraft-core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) },
  },
})
