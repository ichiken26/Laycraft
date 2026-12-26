<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{ demo: Component; code: string; filename: string; language?: string }>()
const instance = ref(0)
const tab = ref<'preview' | 'code'>('preview')
</script>

<template>
  <div class="example-block">
    <div class="example-header">
      <div class="example-tabs" role="group" aria-label="Example view">
        <UButton size="sm" :variant="tab === 'preview' ? 'soft' : 'ghost'" :color="tab === 'preview' ? 'primary' : 'neutral'" icon="i-lucide-play" :aria-pressed="tab === 'preview'" @click="tab = 'preview'">Preview</UButton>
        <UButton size="sm" :variant="tab === 'code' ? 'soft' : 'ghost'" :color="tab === 'code' ? 'primary' : 'neutral'" icon="i-lucide-code" :aria-pressed="tab === 'code'" @click="tab = 'code'">Code</UButton>
      </div>
      <UButton size="sm" icon="i-lucide-rotate-ccw" color="neutral" variant="ghost" aria-label="Reset example" @click="instance++">Reset</UButton>
    </div>
    <div v-show="tab === 'preview'" class="example-preview">
      <ClientOnly>
        <component :is="demo" :key="instance" />
        <template #fallback><div class="loading-preview">Loading interactive example…</div></template>
      </ClientOnly>
    </div>
    <div v-show="tab === 'code'" class="example-code">
      <CodeBlock :code="code" :filename="filename" :language="language || 'vue'" />
    </div>
  </div>
</template>
<style scoped>
.example-block { border: 1px solid var(--ui-border); border-radius: 10px; overflow: hidden; background: var(--ui-bg); }
.example-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--ui-border); padding: 8px 12px; }
.example-tabs { display: flex; gap: 4px; }
.example-preview, .example-code { padding: 14px; }
.loading-preview { display: grid; place-items: center; height: 340px; color: var(--ui-text-muted); font-size: 13px; background: var(--ui-bg-muted); border-radius: 6px; }
</style>
