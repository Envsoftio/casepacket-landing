<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'

defineProps<{ title: string }>()
const id = useId()
const expanded = ref(false)
</script>

<template>
  <nav data-reveal-item>
    <button
      type="button"
      class="footer-toggle"
      :aria-controls="id"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ title }}
      <ChevronDown :size="18" aria-hidden="true" />
    </button>
    <strong>{{ title }}</strong>
    <div :id="id" class="footer-links">
      <slot />
    </div>
  </nav>
</template>
