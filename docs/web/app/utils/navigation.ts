export const navigation = [
  { label: 'Getting started', items: [
    { label: 'Overview', to: '/', icon: 'i-lucide-house' },
    { label: 'Install and create', to: '/docs/get-started', icon: 'i-lucide-rocket' },
  ] },
  { label: 'Engine', items: [
    { label: 'Core driver', to: '/docs/core', icon: 'i-lucide-box' },
    { label: 'World and viewport', to: '/docs/world', icon: 'i-lucide-scan' },
    { label: 'Transforms', to: '/docs/transforms', icon: 'i-lucide-move' },
    { label: 'Layers', to: '/docs/layers', icon: 'i-lucide-layers' },
  ] },
  { label: 'Vue adapter', items: [
    { label: 'Layout composition', to: '/docs/composition', icon: 'i-lucide-layout-template' },
    { label: 'Custom content', to: '/docs/content', icon: 'i-lucide-type' },
    { label: 'Asset drop', to: '/docs/upload', icon: 'i-lucide-upload' },
    { label: 'Save and restore', to: '/docs/scenes', icon: 'i-lucide-save' },
    { label: 'API reference', to: '/docs/api', icon: 'i-lucide-book-open' },
  ] },
]
export const entries = navigation.flatMap(group => group.items)
