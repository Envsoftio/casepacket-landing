<script setup lang="ts">
import { FileText, Files, FileType, Table2 } from '@lucide/vue'
import { featureHeadings } from '~/data/feature-headings'
import SectionHeading from './SectionHeading.vue'
const outputs = [
  [FileText, 'Combined PDF', 'Indexed & paginated'],
  [Files, 'Separate PDF volumes', 'Index for each volume'],
  [FileType, 'Word or PowerPoint draft', 'Text for review, without page layout or images'],
  [Table2, 'Excel or CSV index', 'Page references in a table'],
] as const
</script>
<template>
  <section id="export" class="casepacket-section alt">
    <div class="frame">
      <SectionHeading
        v-bind="featureHeadings.outputs"
        layout="stack"
        topic="Export"
        link="/court-bundle-software/"
        link-label="Court bundle software"
      />
      <div class="outputs" data-reveal="scale">
        <article v-for="[icon, name, caption] in outputs" :key="name" class="panel">
          <component :is="icon" />
          <h3>{{ name }}</h3>
          <small>{{ caption }}</small>
        </article>
      </div>
    </div>
  </section>
</template>
