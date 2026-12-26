<script setup lang="ts">
import { entries } from '~/utils/navigation'
import { apiGroups, guides } from '~/utils/guides'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const guide = computed(() => guides[slug.value])
if (!guide.value) throw createError({ statusCode: 404, statusMessage: 'Guide not found' })
useSeoMeta({ title: () => guide.value?.title ?? 'Guide', description: () => guide.value?.description ?? '' })
const index = computed(() => entries.findIndex(item => item.to === (route.path.replace(/\/$/, '') || '/')))
const previous = computed(() => entries[index.value - 1])
const next = computed(() => entries[index.value + 1])
</script>

<template>
  <article v-if="guide">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <NuxtLink to="/">Docs</NuxtLink>
      <UIcon name="i-lucide-chevron-right" />
      <span>{{ guide.group }}</span>
    </nav>
    <h1 class="page-heading">{{ guide.title }}</h1>
    <p class="page-description">{{ guide.description }}</p>
    <section v-for="snippet in guide.before" :key="snippet.title" class="doc-section">
      <h2>{{ snippet.title }}</h2>
      <p>{{ snippet.description }}</p>
      <CodeBlock :code="snippet.code" :language="snippet.language" :filename="snippet.filename" />
    </section>
    <section v-if="guide.demo && guide.code" class="doc-section">
      <h2>Try it</h2>
      <p>{{ guide.instruction }}</p>
      <ExampleBlock :key="slug" :demo="guide.demo" :code="guide.code" :filename="guide.filename || 'Example.vue'" :language="guide.language" />
    </section>
    <section v-for="snippet in guide.after" :key="snippet.title" class="doc-section">
      <h2>{{ snippet.title }}</h2>
      <p>{{ snippet.description }}</p>
      <CodeBlock :code="snippet.code" :language="snippet.language" :filename="snippet.filename" />
    </section>
    <template v-if="slug === 'api'">
      <section v-for="group in apiGroups" :key="group.title" class="doc-section">
        <h2>{{ group.title }}</h2>
        <div class="overflow-x-auto rounded-lg border border-default">
          <table class="api-table">
            <thead><tr><th scope="col">API</th><th scope="col">Description</th></tr></thead>
            <tbody><tr v-for="row in group.rows" :key="row[0]"><td><code>{{ row[0] }}</code></td><td>{{ row[1] }}</td></tr></tbody>
          </table>
        </div>
      </section>
    </template>
    <nav class="mt-10 flex justify-between gap-4" aria-label="Guide navigation">
      <UButton v-if="previous" :to="previous.to" variant="outline" color="neutral" icon="i-lucide-arrow-left">{{ previous.label }}</UButton>
      <span v-else />
      <UButton v-if="next" :to="next.to" variant="outline" color="neutral" trailing-icon="i-lucide-arrow-right">{{ next.label }}</UButton>
    </nav>
  </article>
</template>
