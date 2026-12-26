<script setup lang="ts">
import { entries, navigation } from '~/utils/navigation'

const route = useRoute()
const currentPath = computed(() => route.path.replace(/\/$/, '') || '/')
const mobileOpen = ref(false)
const query = ref('')
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return term ? entries.filter(item => item.label.toLowerCase().includes(term)) : []
})
watch(() => route.path, () => { mobileOpen.value = false; query.value = '' })
</script>

<template>
  <UApp>
    <header class="site-header">
      <div class="header-inner">
        <NuxtLink to="/" class="brand" aria-label="Laycraft home">
          <img src="/favicon.svg" alt="" width="30" height="30">
          <span>Laycraft</span>
        </NuxtLink>
        <div class="header-actions">
          <div class="search-wrap">
            <UInput v-model="query" icon="i-lucide-search" placeholder="Find a guide" aria-label="Find a guide" size="sm" />
            <div v-if="query" class="search-results">
              <NuxtLink v-for="item in filtered" :key="item.to" :to="item.to" class="search-result">
                <UIcon :name="item.icon" /> {{ item.label }}
              </NuxtLink>
              <p v-if="!filtered.length" class="text-sm text-muted p-3">No matching guides.</p>
            </div>
          </div>
          <UButton to="https://github.com/ichiken26/Laycraft" target="_blank" icon="i-lucide-github" color="neutral" variant="ghost" aria-label="GitHub" />
          <UColorModeButton />
          <UButton class="mobile-toggle" :icon="mobileOpen ? 'i-lucide-x' : 'i-lucide-menu'" variant="ghost" color="neutral" aria-label="Toggle navigation" :aria-expanded="mobileOpen" @click="mobileOpen = !mobileOpen" />
        </div>
      </div>
    </header>
    <div class="site-shell">
      <aside class="sidebar" :class="{ 'sidebar-open': mobileOpen }">
        <nav aria-label="Documentation">
          <div v-for="group in navigation" :key="group.label" class="nav-group">
            <p class="nav-heading">{{ group.label }}</p>
            <NuxtLink v-for="item in group.items" :key="item.to" :to="item.to" class="nav-link" active-class="nav-active" :aria-current="currentPath === item.to ? 'page' : undefined">
              <UIcon :name="item.icon" class="nav-icon" />
              {{ item.label }}
            </NuxtLink>
          </div>
          <div class="package-info">
            <UBadge color="neutral" variant="subtle">v0.0.1</UBadge>
            <a href="https://www.npmjs.com/package/@ko-kage/laycraft-vue" target="_blank" rel="noopener noreferrer">npm package <UIcon name="i-lucide-arrow-up-right" /></a>
          </div>
        </nav>
      </aside>
      <main id="main-content" class="main-content">
        <NuxtPage />
        <footer class="site-footer">
          <span>Laycraft</span>
          <a href="https://github.com/ichiken26/Laycraft" target="_blank" rel="noopener noreferrer">Source on GitHub <UIcon name="i-lucide-arrow-up-right" /></a>
        </footer>
      </main>
    </div>
  </UApp>
</template>
