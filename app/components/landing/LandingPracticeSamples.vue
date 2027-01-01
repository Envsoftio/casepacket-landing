<script setup lang="ts">
import { matterName } from '~/data/example-matter'

defineProps<{ tool?: string }>()
const fees = defineModel<boolean>('fees', { required: true })
const format = ref('Affidavit')
const query = ref('')
const examples = [
  {
    topic: 'Delivery records',
    before: '4',
    after: '7',
    text: 'Keep a receipt with the shipment record.',
  },
  { topic: 'Inspection', before: '8', after: '12', text: 'Record the date of the inspection.' },
]
const results = computed(() =>
  examples.filter((row) =>
    (row.topic + ' ' + row.before + ' ' + row.after)
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
)
</script>

<template>
  <div
    class="bundle-stage practice-example"
    data-preview="legal-drafts"
    :hidden="tool !== 'legal-drafts'"
  >
    <div class="bundle">
      <div class="file-title">
        <img src="/brand/mark-24.svg" width="24" height="24" alt="" />Fictional matter<span
          >Legal drafts</span
        >
      </div>
      <div class="file-body">
        <h3>{{ matterName }}</h3>
        <label
          >Draft format
          <select v-model="format">
            <option>Affidavit</option>
            <option>Letter</option>
          </select>
        </label>
        <div class="draft" aria-live="polite">
          <strong>{{ format }}</strong>
          <p v-if="format === 'Affidavit'">
            I confirm that the parties signed the supply agreement on <mark>14 March 2026</mark>.
          </p>
          <p v-else>
            Please send a copy of the delivery receipt for the agreement dated
            <mark>14 March 2026</mark>.
          </p>
        </div>
        <div class="line"><strong>Source</strong> Agreement.pdf · Page 1</div>
      </div>
    </div>
  </div>
  <div
    class="bundle-stage practice-example"
    data-preview="statutory-research"
    :hidden="tool !== 'statutory-research'"
  >
    <div class="bundle">
      <div class="file-title">
        <img src="/brand/mark-24.svg" width="24" height="24" alt="" />Research<span
          >Fictional example</span
        >
      </div>
      <div class="file-body">
        <h3>Compare provisions</h3>
        <label
          >Search by topic or section
          <input
            v-model="query"
            type="search"
            placeholder="Try delivery or 12"
            maxlength="60"
            autocomplete="off"
          />
        </label>
        <div class="matches" aria-live="polite">
          <div v-for="row in results" :key="row.topic" class="match">
            <strong>{{ row.topic }}</strong>
            <p>Earlier § {{ row.before }} → Revised § {{ row.after }}</p>
            <p>{{ row.text }}</p>
          </div>
          <p v-if="!results.length">No sample matches. Try “delivery” or “inspection”.</p>
        </div>
      </div>
    </div>
  </div>
  <div
    class="bundle-stage practice-example"
    data-preview="daily-practice"
    :hidden="tool !== 'daily-practice'"
  >
    <div class="bundle">
      <div class="file-title">
        <img src="/brand/mark-24.svg" width="24" height="24" alt="" />Fictional matter<span
          >Daily practice</span
        >
      </div>
      <div class="file-body">
        <h3>{{ matterName }}</h3>
        <div class="switch" role="group" aria-label="Sample matter view">
          <button type="button" :aria-pressed="!fees" @click="fees = false">Diary</button>
          <button type="button" :aria-pressed="fees" @click="fees = true">Client billing</button>
        </div>
        <div aria-live="polite">
          <template v-if="fees">
            <strong>Invoice 026</strong>
            <div class="line">Drafting fee <span>₹5,000</span></div>
            <div class="line">Printing expenses <span>₹350</span></div>
            <div class="line">Payment received <span>−₹2,000</span></div>
            <div class="line"><strong>Balance due</strong><strong>₹3,350</strong></div>
          </template>
          <template v-else>
            <strong>16 April 2026</strong>
            <div class="line"><time>09:00</time> Review affidavit</div>
            <div class="line"><time>10:30</time> Hearing · Court 3</div>
            <div class="line"><time>14:00</time> Send client update</div>
            <div class="line"><strong>Hearing reminder</strong> 30 minutes before</div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.practice-example {
  color: var(--ink);
}
.file-body {
  line-height: 1.55;
}
label {
  display: grid;
  gap: 6px;
  margin-block: 18px;
  font-weight: 600;
}
input,
select,
.switch {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--rule);
  border-radius: 7px;
  color: var(--ink);
  background: var(--surface);
}
input,
select {
  font-size: 16px;
  font-weight: 400;
  padding: 9px;
}
.draft {
  background: var(--cool);
  padding: 1em;
  font-family: Georgia, serif;
  font-size: 1.14em;
  margin-bottom: 12px;
  border-radius: 6px;
}
.draft p {
  margin-top: 0.5em;
}
mark {
  background: #ffe794;
  color: #172642;
}
.line,
.match {
  border-top: 1px solid var(--rule);
  padding-block: 0.8em;
}
.line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.matches {
  min-height: 13em;
}
.match p:first-of-type,
time {
  color: var(--link);
  font-weight: 600;
}
.switch {
  display: flex;
  padding: 3px;
  margin: 18px 0;
}
.switch button {
  flex: 1;
  min-height: 42px;
  font-weight: 600;
  border-radius: 5px;
}
.switch button[aria-pressed='true'] {
  color: var(--link);
  background: var(--brand-soft);
}
@media screen and (prefers-reduced-motion: no-preference) {
  .practice-example:not([hidden]) .bundle {
    animation: reveal-example 0.36s var(--settle);
  }
  @keyframes reveal-example {
    from {
      opacity: 0.25;
    }
    to {
      opacity: 1;
    }
  }
}
</style>
