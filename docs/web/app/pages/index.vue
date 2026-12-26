<script setup lang="ts">
import CompositionExample from '~/demos/CompositionExample.vue'
import code from '~/demos/CompositionExample.vue?raw'

useSeoMeta({ title: '2D editing engine' })
const links = [
  { title: 'Core driver', description: 'Run geometry and editing commands without a UI framework.', icon: 'i-lucide-box', to: '/docs/core' },
  { title: 'World and viewport', description: 'Define the world, grid, zoom, and pan.', icon: 'i-lucide-scan', to: '/docs/world' },
  { title: 'Transforms and layers', description: 'Move, resize, rotate, and arrange objects.', icon: 'i-lucide-layers', to: '/docs/transforms' },
  { title: 'Custom content', description: 'Render any component and extend the editor.', icon: 'i-lucide-type', to: '/docs/content' },
]
</script>

<template>
  <div>
    <section class="hero">
      <div class="hero-kicker"><span class="hero-dot" /> Rust / WebAssembly · Vue</div>
      <h1>Make anything<br><span>editable.</span></h1>
      <p>Laycraft is a content-agnostic 2D editing engine. Render your own components and move, resize, rotate, or arrange them in a few lines of Vue.</p>
      <div class="flex flex-wrap gap-3 mt-5">
        <UButton to="/docs/get-started" size="lg" trailing-icon="i-lucide-arrow-right">Get started</UButton>
        <UButton to="/docs/core" size="lg" variant="outline" color="neutral">Explore the core</UButton>
      </div>
    </section>
    <section class="mt-8">
      <div class="flex items-center justify-between mb-3 gap-3">
        <h2 class="text-lg font-semibold text-highlighted">Try the editor</h2>
        <span class="text-xs text-muted">Drag · Resize · Rotate · Right-click</span>
      </div>
      <ExampleBlock :demo="CompositionExample" :code="code" filename="CompositionExample.vue" />
    </section>
    <section class="doc-section">
      <h2>Install</h2>
      <CodeBlock code="npm install @ko-kage/laycraft-vue" language="bash" filename="Terminal" />
    </section>
    <section class="doc-section">
      <h2>Explore the API</h2>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
        <NuxtLink v-for="item in links" :key="item.to" :to="item.to" class="guide-card">
          <UIcon :name="item.icon" class="guide-icon" />
          <div class="min-w-0">
            <h3>{{ item.title }}</h3>
            <p>{{ item.description }}</p>
          </div>
          <UIcon name="i-lucide-arrow-up-right" class="link-arrow" />
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
<style scoped>
.hero { padding: 12px 0 6px; }
.hero-kicker { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--ui-text-muted); }
.hero-dot { width: 7px; height: 7px; background: var(--ui-primary); border-radius: 50%; }
.hero h1 { font-weight: 780; font-size: clamp(2.8rem, 6vw, 4.35rem); line-height: .99; letter-spacing: -.072em; color: var(--ui-text-highlighted); margin: 14px 0 16px; }
.hero h1 span { color: var(--ui-primary); }
.hero p { color: var(--ui-text-muted); font-size: 16px; line-height: 1.65; max-width: 58ch; }
.guide-card { display: flex; gap: 12px; align-items: flex-start; padding: 17px; border: 1px solid var(--ui-border); border-radius: 8px; }
.guide-card:hover { border-color: var(--ui-primary); background: var(--ui-bg-muted); }
.guide-icon { width: 22px; height: 22px; flex-shrink: 0; color: var(--ui-primary); }
.guide-card h3 { color: var(--ui-text-highlighted); font-weight: 600; font-size: 14px; }
.guide-card p { font-size: 12px; color: var(--ui-text-muted); line-height: 1.55; margin-top: 4px; }
.link-arrow { width: 16px; height: 16px; color: var(--ui-text-muted); flex-shrink: 0; margin-left: auto; }
</style>
