<script setup lang="ts">
import {
  DialogRoot,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from 'reka-ui'
defineProps<{ title: string; confirmLabel: string }>()
const emit = defineEmits<{ cancel: []; confirm: [] }>()
const opener = import.meta.client ? document.activeElement : null
function restoreFocus(event: Event) {
  if (opener instanceof HTMLElement && opener.isConnected) {
    event.preventDefault()
    opener.focus()
  }
}
</script>
<template>
  <DialogRoot :open="true" @update:open="!$event && emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="ui-overlay" />
      <DialogContent class="ui-dialog" @close-auto-focus="restoreFocus">
        <DialogTitle class="text-xl font-semibold">{{ title }}</DialogTitle>
        <DialogDescription class="mt-3 text-sm wrap-anywhere"><slot /></DialogDescription>
        <div class="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" class="ui-button ui-button--secondary" @click="emit('cancel')">
            Cancel
          </button>
          <button type="button" class="ui-button ui-button--primary" @click="emit('confirm')">
            {{ confirmLabel }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
