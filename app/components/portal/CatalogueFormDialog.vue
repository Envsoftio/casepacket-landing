<script setup lang="ts">
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'

const props = defineProps<{
  open: boolean
  title: string
  description?: string
  opener?: HTMLElement
  wide?: boolean
}>()
const emit = defineEmits<{ dismiss: [] }>()

function restoreFocus(event: Event) {
  if (!props.opener?.isConnected) return
  event.preventDefault()
  props.opener.focus()
}
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('dismiss')">
    <DialogPortal>
      <DialogOverlay class="ui-overlay staff-catalogue-overlay" />
      <DialogContent
        class="portal-member-dialog ui-dialog staff-catalogue-dialog"
        :class="wide ? 'max-w-2xl' : 'max-w-lg'"
        v-bind="description ? {} : { 'aria-describedby': undefined }"
        @pointer-down-outside.prevent
        @close-auto-focus="restoreFocus"
      >
        <DialogTitle class="text-xl font-semibold">{{ title }}</DialogTitle>
        <DialogDescription v-if="description" class="mt-1 text-sm text-casepacket-muted">
          {{ description }}
        </DialogDescription>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
