import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ command }) => ({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [vue()],
  // Serve live sources during development. Production examples consume the
  // built workspace package (including its CSS and standalone Wasm asset).
  resolve: {
    alias: command === 'serve'
      ? {
          '@laycraft/vue/style.css': fileURLToPath(new URL('../../packages/vue/src/style.css', import.meta.url)),
          '@laycraft/vue': fileURLToPath(new URL('../../packages/vue/src/index.ts', import.meta.url)),
          '@laycraft/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
        }
      : {},
  },
}))
