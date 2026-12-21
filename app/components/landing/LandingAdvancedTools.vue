<script setup lang="ts">
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent, PopoverClose } from 'reka-ui'
import {
  RectangleEllipsis,
  Eraser,
  Signature,
  PanelsTopLeft,
  Clock,
  ListOrdered,
  MessageSquareText,
  X,
} from '@lucide/vue'
import { featureHeadings } from '~/data/feature-headings'
import SectionHeading from './SectionHeading.vue'
const tools = [
  [RectangleEllipsis, 'Password', 'Access protection', 'Set a password for a PDF export.'],
  [Eraser, 'Redaction', 'Review marked text', 'Check the redacted copy before sharing it.'],
  [
    Signature,
    'Signature review',
    'Review signed originals',
    'Check signature indicators or mark a visible signature for review before changing the working copy.',
  ],
  [
    PanelsTopLeft,
    'Watermark',
    'Custom opacity',
    'Preview the mark on a working page before building the bundle.',
  ],
  [Clock, 'Timestamp', 'Date and time', 'Add the build time to document pages in the bundle.'],
  [
    ListOrdered,
    'Pagination',
    'Bates numbering',
    'Number pages consistently across the parts of the bundle.',
  ],
  [
    MessageSquareText,
    'Annotations',
    'Bench notes',
    'Add private comments to a working copy. They stay out of the bundle by default.',
  ],
] as const
</script>
<template>
  <section id="production-tools" class="casepacket-section alt">
    <div class="frame">
      <SectionHeading v-bind="featureHeadings.tools" layout="center" topic="Production tools" />
      <div class="utility-grid" data-reveal="scale">
        <PopoverRoot v-for="[icon, name, caption, detail] in tools" :key="name">
          <PopoverTrigger class="utility-card" data-reveal-item data-spotlight>
            <span class="icon-tile"><component :is="icon" /></span>
            <strong>{{ name }}</strong>
            <small>{{ caption }}</small>
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent :side-offset="6" class="casepacket-popover">
              <strong>{{ name }}</strong>
              <p>{{ detail }}</p>
              <PopoverClose aria-label="Close details"><X :size="15" /></PopoverClose>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      </div>
    </div>
  </section>
</template>
