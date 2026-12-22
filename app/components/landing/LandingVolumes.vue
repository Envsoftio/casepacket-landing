<script setup lang="ts">
import { sampleTracker } from '~/utils/public-events'
import { ToggleGroupRoot, ToggleGroupItem, ProgressRoot, ProgressIndicator } from 'reka-ui'
import { featureHeadings } from '~/data/feature-headings'
import { vAnimateChange } from '~/utils/landing/animate-change'
import SectionHeading from './SectionHeading.vue'
const target = ref(300)
const documents = [18, 24, 60, 194, 125, 170, 148, 125]
const totalPages = documents.reduce((total, pages) => total + pages, 0)
const volumes = computed(() => {
  const result: { start: number; pages: number; count: number }[] = []
  let next = 1
  for (const size of documents) {
    let current = result.at(-1)
    if (!current || current.pages + size > target.value) {
      current = { start: next, pages: 0, count: 0 }
      result.push(current)
    }
    current.pages += size
    current.count++
    next += size
  }
  return result
})
function description(index: number, pages: number) {
  if (pages > target.value)
    return 'This example keeps the long document together. In the app, review a split or change the limit.'
  if (index === volumes.value.length - 1) return 'The last volume ends on page ' + totalPages + '.'
  return (
    'Leaves ' +
    (target.value - pages) +
    ' pages below target before adding the index for Volume ' +
    (index + 1) +
    '.'
  )
}
const sampleChanged = sampleTracker('volumes')
</script>
<template>
  <section id="volumes" class="casepacket-section">
    <div class="frame">
      <SectionHeading v-bind="featureHeadings.volumes" layout="stack" topic="Volume allocation" />
      <div class="target-row">
        <strong>Page target for this {{ totalPages }}-page example</strong>
        <ToggleGroupRoot
          type="single"
          :model-value="String(target)"
          aria-label="Target pages per volume"
          @update:model-value="
            (v) => {
              if (v && Number(v) !== target) {
                target = Number(v)
                sampleChanged()
              }
            }
          "
        >
          <ToggleGroupItem v-for="n in [150, 200, 300, 450]" :key="n" :value="String(n)">
            {{ n === 300 ? '~' : '' }}{{ n }} pages
          </ToggleGroupItem>
        </ToggleGroupRoot>
      </div>
      <TransitionGroup
        name="casepacket-volume"
        tag="div"
        class="volume-grid"
        data-reveal="fade-left"
        data-tilt
        aria-live="polite"
      >
        <article v-for="(volume, i) in volumes" :key="i" class="volume-card panel">
          <header>
            <h3>Volume {{ i + 1 }}</h3>
            <span v-animate-change="target" class="status-tag">
              {{ volume.pages }} / {{ target }} pp
            </span>
          </header>
          <small v-animate-change="target">
            Pages {{ volume.start }}–{{ volume.start + volume.pages - 1 }} · {{ volume.count }}
            {{ volume.count === 1 ? 'document' : 'documents' }}
          </small>
          <ProgressRoot
            :model-value="Math.min(volume.pages, target)"
            :max="target"
            :aria-label="'Capacity for volume ' + (i + 1)"
            class="capacity"
          >
            <ProgressIndicator
              :style="{ width: Math.min(100, (volume.pages / target) * 100) + '%' }"
            />
          </ProgressRoot>
          <p>{{ description(i, volume.pages) }}</p>
        </article>
      </TransitionGroup>
    </div>
  </section>
</template>
