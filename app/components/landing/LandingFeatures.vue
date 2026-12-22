<script setup lang="ts">
const demoInteractions: (keyof HTMLElementEventMap)[] = [
  'pointerenter',
  'pointerdown',
  'click',
  'focus',
  'keydown',
]
</script>

<template>
  <section id="product" class="wrap explorer" aria-labelledby="product-title">
    <h2 id="product-title">One workspace for your case files</h2>
    <div
      ref="track"
      class="feature-track"
      :class="{ 'is-live': live }"
      :style="{ '--count': features.length }"
    >
      <div
        ref="frame"
        class="feature-frame"
        :class="{ stepping: direction !== 0 }"
        :style="{ '--direction': direction }"
      >
        <a class="skip-tour" href="#workflow">Skip feature tour</a>
        <div ref="bar" class="tabs feature-tabs" role="tablist" aria-label="CasePacket features">
          <button
            v-for="(feature, i) in features"
            :id="feature.id"
            :key="feature.id"
            type="button"
            role="tab"
            :disabled="!live"
            :aria-controls="feature.id + '-panel'"
            :aria-selected="current === i"
            :tabindex="current === i ? 0 : -1"
            @click="seek(i)"
            @keydown="onTabKey($event, i)"
          >
            <svg aria-hidden="true"><use :href="'#' + feature.icon" /></svg>
            {{ feature.label }}
          </button>
          <span ref="meter" class="tab-meter" aria-hidden="true"></span>
        </div>
        <div ref="tour" class="tour" @focusin="revealControl">
          <div
            v-for="(feature, i) in features"
            :id="feature.id + '-panel'"
            :key="feature.id"
            class="feature-copy"
            role="tabpanel"
            :aria-labelledby="feature.id"
            :hidden="current !== i"
          >
            <h3 :id="feature.anchor">{{ feature.title }}</h3>
            <p>{{ feature.description }}</p>
            <ul class="checks">
              <li v-for="item in feature.checks" :id="item.id" :key="item.text">
                <svg aria-hidden="true"><use href="#check" /></svg>
                {{ item.text }}
              </li>
            </ul>
            <p v-if="feature.tip" class="tip">{{ feature.tip }}</p>
            <NuxtLink class="text-link ui-data-link" :to="feature.path" no-prefetch>
              {{ feature.link }}
              <svg aria-hidden="true"><use href="#arrow" /></svg>
            </NuxtLink>
          </div>
          <LandingSampleIndex ref="sample" :interactive="live" :hidden="tool !== 'bundles'" />
          <!-- Without scripting the agreement follows the PDF editing example. -->
          <div
            class="paper-stage"
            data-preview="pdf-tools ocr local-ai"
            :data-tool="live ? tool : 'pdf-tools'"
            :hidden="tool === 'bundles' || tool === 'security'"
          >
            <div id="document-generation" class="sample-paper">
              <div class="paper-header">
                <svg aria-hidden="true"><use href="#file" /></svg>
                Agreement.pdf <span>Working copy</span>
              </div>
              <article>
                <h3>Supply agreement</h3>
                <p>
                  On <mark class="ai-mark">14 March 2026</mark>, Aster Works agreed to supply 240
                  steel brackets to Banyan Projects.
                </p>
                <h4>3.2 &nbsp; Delivery and records</h4>
                <p>
                  Each party will keep the signed agreement and a
                  <mark class="edit-mark"><span>delivery receipt</span> for each shipment</mark>.
                </p>
              </article>
            </div>
            <div class="annotation">
              <div data-for="pdf-tools" :hidden="tool !== 'pdf-tools'">
                <h4>
                  <svg aria-hidden="true"><use href="#edit" /></svg>Review note
                </h4>
                <p>Check the date on the signed receipt.</p>
              </div>
              <div data-for="ocr" :hidden="tool !== 'ocr'">
                <h4>
                  <svg aria-hidden="true"><use href="#scan" /></svg>Search results
                </h4>
                <p>“delivery receipt” &nbsp; · &nbsp; 1 match on this page</p>
              </div>
              <div data-for="local-ai" :hidden="tool !== 'local-ai'">
                <h4>
                  <svg aria-hidden="true"><use href="#spark" /></svg>Suggested event
                </h4>
                <p>14 March 2026 &nbsp; · &nbsp; Supply agreed</p>
              </div>
            </div>
          </div>
          <div class="vault-stage" data-preview="security" :hidden="tool !== 'security'">
            <svg class="vault-icon" aria-hidden="true"><use href="#shield" /></svg>
            <strong>Encrypted workspace</strong>
            <span>On this computer</span>
            <div class="vault-file">
              <svg aria-hidden="true"><use href="#folder" /></svg>
              Working copies
              <svg aria-hidden="true"><use href="#lock" /></svg>
            </div>
            <div class="vault-file">
              <svg aria-hidden="true"><use href="#file" /></svg>
              Matter backup.casepacket
              <svg aria-hidden="true"><use href="#lock" /></svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
