<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'

defineProps<{ title: string }>()
const id = useId()
const expanded = ref(false)
const ready = ref(false)

// Leave all links visible until the disclosure button can respond.
onMounted(() => {
  ready.value = true
})
</script>

<template>
  <nav data-reveal-item>
    <button
      v-if="ready"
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
