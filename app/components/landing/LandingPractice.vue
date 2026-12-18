<script setup lang="ts">
import { tabDestination } from '~/utils/tabNavigation'

const practices = [
  {
    id: 'advocates',
    label: 'Advocates',
    title: 'Prepare a brief on your own desktop',
    description:
      'Bring petitions, correspondence and scanned annexures into one matter. Find a clause, check a date and build the indexed PDF you need for the hearing.',
    link: '#pdf-tools',
    action: 'Explore PDF tools',
    photo: '/home/advocate.webp',
    alt: 'An advocate reviewing a case in his study',
  },
  {
    id: 'chambers',
    label: 'Chambers',
    title: 'Keep the brief current as papers arrive',
    description:
      'Add a late affidavit or replace a working copy, then rebuild the bundle. The index and page numbers follow the new order, so everyone can refer to the same page.',
    link: '#pagination',
    action: 'Try the sample index',
    photo: '/home/chambers.webp',
    alt: 'Two advocates discussing an open case file in chambers',
  },
  {
    id: 'firms',
    label: 'Law firms',
    title: 'Make a large matter easier to navigate',
    description:
      'Divide a long record into volumes, each with its own index. Check the page ranges and export a spreadsheet of references for the team reviewing the matter.',
    link: '/court-bundle-software/',
    action: 'See export options',
    photo: '/home/firm.webp',
    alt: 'Law firm partners discussing case papers at a meeting',
  },
]
const current = ref(0)
const direction = ref(1)
const tabs = useTemplateRef('tabs')
const interactive = ref(false)
onMounted(() => {
  interactive.value = true
})

function select(index: number, focus = false) {
  if (index !== current.value) direction.value = Math.sign(index - current.value)
  current.value = index
  if (focus) tabs.value?.[index]?.focus({ preventScroll: true })
}

function move(event: KeyboardEvent, index: number) {
  const next = tabDestination(event, index, practices.length)
  if (next !== undefined) select(next, true)
}

function navigate(hash: string, focus: boolean) {
  const index = practices.findIndex(({ id }) => '#' + id === hash)
  if (index < 0) return false
  select(index, focus)
  return true
}
defineExpose({ navigate })
</script>

<template>
  <section
    id="teams"
    class="wrap audiences"
    aria-labelledby="teams-heading"
    :style="{ '--direction': direction }"
  >
    <h2 id="teams-heading">CasePacket for your practice</h2>
    <div class="tabs team-tabs" role="tablist" aria-label="Type of practice">
      <button
        v-for="({ id, label }, index) in practices"
        :id="id"
        :key="id"
        ref="tabs"
        type="button"
        role="tab"
        :disabled="!interactive"
        :aria-controls="id + '-panel'"
        :aria-selected="index === current"
        :tabindex="index === current ? 0 : -1"
        @click="select(index)"
        @keydown="move($event, index)"
      >
        {{ label }}
      </button>
    </div>
    <div
      v-for="(practice, index) in practices"
      :id="practice.id + '-panel'"
      :key="practice.id"
      class="team-panel navy"
      role="tabpanel"
      :aria-labelledby="practice.id"
      :hidden="index !== current"
    >
      <div>
        <h3>{{ practice.title }}</h3>
        <p>{{ practice.description }}</p>
        <a class="text-link ui-data-link" :href="practice.link">
          {{ practice.action }} <svg aria-hidden="true"><use href="#arrow" /></svg>
        </a>
      </div>
      <img :src="practice.photo" :alt="practice.alt" width="1200" height="900" loading="lazy" />
    </div>
  </section>
</template>
