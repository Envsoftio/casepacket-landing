<script setup lang="ts">
import { useFeatureTour } from '~/composables/useFeatureTour'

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
    alt: 'An advocate working on a laptop beside a stack of case files',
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
    title: 'Split a large bundle into volumes',
    description:
      'Set a page target and check where each volume ends. Export each volume with its own index and share the page references with your team in Excel or CSV.',
    link: '/court-bundle-software/',
    action: 'See export options',
    photo: '/home/firm.webp',
    alt: 'Three members of a law firm discussing case papers at a meeting',
  },
]

const { live, current, direction, seek, onTabKey, revealControl } = useFeatureTour(practices.length)

function navigate(hash: string, focus: boolean) {
  const index = practices.findIndex(({ id }) => hash === '#' + id || hash === '#' + id + '-panel')
  if (index < 0) return false
  seek(index, focus)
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
    <h2 id="teams-heading">Court bundle software for your practice</h2>
    <div
      ref="track"
      class="feature-track"
      :class="{ 'is-live': live }"
      :style="{ '--count': practices.length }"
    >
      <div ref="frame" class="feature-frame">
        <a class="skip-tour" href="#resources">Skip practice tour</a>
        <div ref="bar" class="tabs team-tabs" role="tablist" aria-label="Type of practice">
          <button
            v-for="({ id, label }, index) in practices"
            :id="id"
            :key="id"
            type="button"
            role="tab"
            :disabled="!live"
            :aria-controls="id + '-panel'"
            :aria-selected="index === current"
            :tabindex="index === current ? 0 : -1"
            @click="seek(index)"
            @keydown="onTabKey($event, index)"
          >
            {{ label }}
          </button>
          <span ref="meter" class="tab-meter" aria-hidden="true"></span>
        </div>
        <div ref="tour" class="team-panels" @focusin="revealControl">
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
            <img
              :src="practice.photo"
              :alt="practice.alt"
              width="1200"
              height="900"
              loading="lazy"
            />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
