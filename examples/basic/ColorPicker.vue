<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ label: string; modelValue: string; transparent?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [color: string] }>()
const palette = ['#000000', '#ffffff', '#64748b', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#a16207']
const draft = ref(props.modelValue)
watch(() => props.modelValue, (value) => { draft.value = value })
const valid = (value: string) => /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)
function apply(value: string) {
  draft.value = value
  if (valid(value) || (props.transparent && value === 'transparent')) emit('update:modelValue', value)
}
</script>

<template>
  <fieldset class="color-picker">
    <legend>{{ label }}</legend>
    <div class="palette">
      <button v-if="transparent" type="button" title="透明" aria-label="透明"
        class="swatch transparent" :aria-pressed="modelValue === 'transparent'" @click="apply('transparent')" />
      <button v-for="color in palette" :key="color" type="button" :title="color"
        :aria-label="label + ' ' + color" :aria-pressed="modelValue.toLowerCase() === color"
        class="swatch" :style="{ background: color }" @click="apply(color)" />
    </div>
    <input :aria-label="label + ' HEX'" :value="draft" placeholder="#RRGGBB" maxlength="11"
      :aria-invalid="!valid(draft) && !(transparent && draft === 'transparent')"
      @input="apply(($event.target as HTMLInputElement).value.trim())"
      @blur="draft = modelValue" />
  </fieldset>
</template>

<style scoped>
.color-picker { margin: 6px 0 0; padding: 3px 6px 6px; border: 0; min-width: 0; }
legend { font-weight: 600; padding: 0; }
.palette { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0; }
.swatch { width: 19px; height: 19px; border: 1px solid #94a3b8; border-radius: 3px; cursor: pointer; }
.swatch[aria-pressed="true"] { outline: 2px solid #2563eb; outline-offset: 1px; }
.transparent { background: repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 0 / 10px 10px; }
input { box-sizing: border-box; width: 100%; padding: 4px; border: 1px solid #cbd5e1; border-radius: 4px; font: inherit; }
input[aria-invalid="true"] { border-color: #dc2626; }
</style>
