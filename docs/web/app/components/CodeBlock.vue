<script setup lang="ts">
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import json from 'highlight.js/lib/languages/json'
import css from 'highlight.js/lib/languages/css'

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('json', json)
hljs.registerLanguage('css', css)

const props = withDefaults(defineProps<{ code: string; language?: string; filename?: string }>(), { language: 'typescript' })
const status = ref<'idle' | 'copied' | 'error'>('idle')
const highlighted = computed(() => hljs.highlight(props.code.trim(), { language: props.language === 'vue' ? 'xml' : props.language }).value)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.code.trim())
    status.value = 'copied'
  } catch { status.value = 'error' }
}
watch(() => props.code, () => { status.value = 'idle' })
</script>

<template>
  <div class="code-block">
    <div class="code-heading">
      <span>{{ filename || language }}</span>
      <UButton :icon="status === 'copied' ? 'i-lucide-check' : 'i-lucide-copy'" variant="ghost" color="neutral" size="xs" :aria-label="status === 'copied' ? 'Copied' : 'Copy code'" @click="copy">
        {{ status === 'copied' ? 'Copied' : status === 'error' ? 'Select code to copy' : 'Copy' }}
      </UButton>
    </div>
    <pre tabindex="0"><code v-html="highlighted" /></pre>
  </div>
</template>
<style scoped>
.code-block { border: 1px solid var(--ui-border); border-radius: 8px; overflow: hidden; min-width: 0; background: var(--ui-bg-muted); }
.code-heading { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px 6px 14px; border-bottom: 1px solid var(--ui-border); color: var(--ui-text-muted); font: 11px var(--font-mono); }
pre { overflow: auto; padding: 15px; margin: 0; font: 12px/1.65 var(--font-mono); color: var(--ui-text-highlighted); max-height: 580px; tab-size: 2; }
:deep(.hljs-keyword), :deep(.hljs-selector-tag) { color: #a21caf; }
:deep(.hljs-string), :deep(.hljs-attr) { color: #047857; }
:deep(.hljs-number), :deep(.hljs-literal) { color: #b45309; }
:deep(.hljs-title), :deep(.hljs-name), :deep(.hljs-built_in) { color: #1d4ed8; }
:deep(.hljs-comment), :deep(.hljs-meta) { color: #64748b; }
:global(.dark) :deep(.hljs-keyword), :global(.dark) :deep(.hljs-selector-tag) { color: #e879f9; }
:global(.dark) :deep(.hljs-string), :global(.dark) :deep(.hljs-attr) { color: #6ee7b7; }
:global(.dark) :deep(.hljs-number), :global(.dark) :deep(.hljs-literal) { color: #fbbf24; }
:global(.dark) :deep(.hljs-title), :global(.dark) :deep(.hljs-name), :global(.dark) :deep(.hljs-built_in) { color: #93c5fd; }
:global(.dark) :deep(.hljs-comment), :global(.dark) :deep(.hljs-meta) { color: #94a3b8; }
</style>
