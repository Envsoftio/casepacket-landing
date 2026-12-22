<script setup lang="ts">
import { sampleTracker } from '~/utils/public-events'
import {
  DialogRoot,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
  Label,
} from 'reka-ui'
import { CircleCheck, CircleAlert } from '@lucide/vue'
import { featureHeadings } from '~/data/feature-headings'
import { categories } from '~/data/example-matter'
import { vAnimateChange } from '~/utils/landing/animate-change'
import SectionHeading from './SectionHeading.vue'
const findings = [
  { title: 'Index date missing: Affidavit.pdf', action: 'Add date', label: 'Index date' },
  {
    title: 'Check how Additional records.pdf is grouped',
    action: 'Assign category',
    label: 'Document category',
  },
  {
    title: 'Confirm the bundle’s starting page',
    action: 'Review numbering',
    label: 'Starting page',
  },
] as const
const editing = ref<number | null>(null)
const values = ref(['', '', ''])
const input = ref('')
const remaining = computed(() => values.value.filter((v) => !v).length)
let editButton: HTMLButtonElement | undefined
function edit(index: number, event: MouseEvent) {
  editButton = event.currentTarget as HTMLButtonElement
  editing.value = index
  input.value = values.value[index] || (index === 2 ? '1' : '')
}
function restoreFocus(event: Event) {
  if (!editButton) return
  event.preventDefault()
  editButton.focus({ preventScroll: true })
}
function save() {
  if (editing.value === null || !input.value) return
  if (values.value[editing.value] !== input.value) sampleChanged()
  values.value[editing.value] = input.value
  editing.value = null
}
const sampleChanged = sampleTracker('validation')
</script>
<template>
  <section id="validation" class="casepacket-section alt">
    <div class="frame validation-grid">
      <div>
        <SectionHeading
          v-bind="featureHeadings.validation"
          layout="stack"
          topic="Bundle validation"
        />
        <p class="review-note">
          <strong>Review before filing.</strong>
          Check the final bundle against the court’s requirements.
        </p>
      </div>
      <div class="panel inspector" data-reveal="fade-right" data-tilt>
        <header>
          <strong>Sample review checklist</strong>
          <span v-animate-change="remaining" aria-live="polite"
            >{{ remaining }} {{ remaining === 1 ? 'item' : 'items' }} to inspect</span
          >
        </header>
        <div class="check-row">
          <CircleCheck />
          Index generated
          <small>Page references present</small>
        </div>
        <div class="check-row">
          <CircleCheck />
          Bookmarks hierarchy generated
          <small>Check each destination</small>
        </div>
        <div
          v-for="(finding, i) in findings"
          :key="finding.title"
          class="check-row"
          :class="{ attention: !values[i] }"
        >
          <component :is="values[i] ? CircleCheck : CircleAlert" />
          <span v-animate-change="values[i]">
            {{ values[i] ? finding.label + ': ' + values[i] : finding.title }}
          </span>
          <button @click="edit(i, $event)">{{ values[i] ? 'Edit' : finding.action }}</button>
        </div>
      </div>
      <DialogRoot
        :open="editing !== null"
        @update:open="
          (open) => {
            if (!open) editing = null
          }
        "
      >
        <DialogPortal>
          <DialogOverlay class="casepacket-overlay" />
          <DialogContent
            v-if="editing !== null"
            class="casepacket-dialog"
            @close-auto-focus="restoreFocus"
          >
            <DialogTitle>{{ findings[editing]?.action }}</DialogTitle>
            <DialogDescription>Update this finding in the sample bundle.</DialogDescription>
            <form @submit.prevent="save">
              <Label for="finding-value">{{ findings[editing]?.label }}</Label>
              <CasePacketSelect
                v-if="editing === 1"
                id="finding-value"
                v-model="input"
                :options="categories"
                placeholder="Choose a category"
              />
              <CasePacketField v-else
                ><input
                  id="finding-value"
                  v-model="input"
                  :type="editing === 0 ? 'date' : 'number'"
                  :min="editing === 2 ? 1 : undefined"
                  required
              /></CasePacketField>
              <div class="dialog-actions">
                <DialogClose class="action secondary" type="button">Cancel</DialogClose>
                <button class="action primary" :disabled="!input">Save change</button>
              </div>
            </form>
          </DialogContent>
        </DialogPortal>
      </DialogRoot>
    </div>
  </section>
</template>
