<script setup lang="ts" generic="T = unknown">
import { computed } from 'vue'
import type { LaycraftObject } from '@ko-kage/laycraft-core'
const props = defineProps<{ object: LaycraftObject<T>; selected?: boolean }>()
const style = computed(() => ({
  left: props.object.x + 'px',
  top: props.object.y + 'px',
  width: props.object.width + 'px',
  height: props.object.height + 'px',
  transform: 'rotate(' + props.object.rotation + 'deg)',
  zIndex: -Math.trunc(props.object.zIndex),
}))
</script>

<template>
  <div
    v-if="object.visible"
    class="laycraft-item"
    :style="style"
    :data-laycraft-id="object.id"
    :data-selected="selected || undefined"
  >
    <div class="laycraft-content"><slot :object="object" :selected="!!selected" /></div>
    <slot name="overlay" :object="object" :selected="!!selected" />
  </div>
</template>
