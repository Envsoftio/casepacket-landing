<script setup lang="ts">
import { sampleTracker } from '~/utils/public-events'
import { ToolbarRoot, ToolbarButton } from 'reka-ui'
import { agreementRecordsClause } from '~/data/example-matter'
import { featureHeadings } from '~/data/feature-headings'
import { vAnimateChange } from '~/utils/landing/animate-change'
import SectionHeading from './SectionHeading.vue'
const operations: Record<string, string> = {
  Merge: 'Two working copies are combined into one document.',
  Split: 'The working copy is split at the selected page.',
  Extract: 'The selected page is copied into a separate document.',
  Reorder: 'Page 2 now appears before page 1 in the working copy.',
  Replace: 'The selected page is replaced in the working copy.',
  Insert: 'A new page is inserted after the current page.',
  Delete: 'The selected page is removed from the working copy.',
  Highlight: 'The selected clause is highlighted for review.',
  Comment: 'A review note is attached to the selected clause.',
  Redact: 'Review marked text before exporting a redacted copy.',
  Rotate: 'The working page is rotated 90 degrees clockwise.',
  Crop: 'The margins of the working page are trimmed.',
}
const selection = ref('Highlight')
const changed = ref(false)
function focusTool(event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement
  button.focus({ preventScroll: true })
}

function apply(tool: string) {
  selection.value = tool
  changed.value = true
  sampleChanged()
}
const sampleChanged = sampleTracker('pdf-engine')
</script>
<template>
  <section id="pdf-engine" class="casepacket-section">
    <div class="frame home-feature" data-reverse>
      <SectionHeading
        v-bind="featureHeadings.pdf"
        topic="PDF tools"
        link="/pdf-pagination-software/"
        link-label="PDF pagination"
      />
      <div class="pdf-bench panel" data-reveal="fade-left" data-tilt>
        <ToolbarRoot aria-label="Sample PDF tools" class="pdf-toolbar">
          <template
            v-for="(group, index) in [
              Object.keys(operations).slice(0, 7),
              Object.keys(operations).slice(7),
            ]"
            :key="index"
          >
            <strong>{{ index ? 'Page tools' : 'Document tools' }}</strong>
            <ToolbarButton
              v-for="tool in group"
              :key="tool"
              :aria-pressed="selection === tool"
              :class="{ danger: tool === 'Delete' }"
              @mousedown.left.prevent="focusTool"
              @click="apply(tool)"
            >
              {{ tool }}
            </ToolbarButton>
          </template>
        </ToolbarRoot>
        <div class="two-col pdf-details">
          <article v-animate-change="changed ? selection : null" class="pdf-paper">
            <small>Agreement.pdf · Working copy</small>
            <h3>3.2. Agreement and delivery records</h3>
            <p>{{ agreementRecordsClause }}</p>
            <p v-if="changed" class="mt-3" role="status">
              {{ selection }} preview · {{ operations[selection] }}
            </p>
            <footer>
              Page 1 of {{ selection === 'Delete' ? 38 : selection === 'Insert' ? 40 : 39 }}　 Zoom
              100%　
              <span class="positive">Sample working copy</span>
            </footer>
          </article>
          <div class="pdf-notes">
            <article>
              <h3 class="demo-subheading">Bring different source formats together</h3>
              <p>
                Import PDFs and images. In a protected desktop workspace, add DOCX and PPTX files
                too. Check the converted PDF for changes to fonts and page breaks.
              </p>
            </article>
            <article>
              <h3 class="demo-subheading">Prepare the output you need</h3>
              <p>
                Compare file sizes and check small print and seals before you include a scan in the
                bundle.
                <NuxtLink class="ui-action-link" to="/pdf-compression/" no-prefetch
                  >How to compress court PDFs</NuxtLink
                >
              </p>
            </article>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
