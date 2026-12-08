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
      <DialogOverlay class="fixed inset-0 z-50 bg-[var(--scrim)]" />
      <DialogContent
        class="portal-member-dialog fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-1/2 overflow-y-auto rounded-xl bg-casepacket-surface p-4 text-casepacket-heading shadow-xl sm:p-6"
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
