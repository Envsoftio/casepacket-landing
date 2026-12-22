<script setup lang="ts">
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'
</script>

<template>
  <section id="faq" class="casepacket-section" aria-labelledby="faq-title">
    <div class="frame faq-layout">
      <div class="faq-intro">
        <header class="section-heading stack">
          <h2 id="faq-title">Frequently asked questions</h2>
        </header>
        <aside class="panel faq-support" data-reveal>
          <h3>Still have questions?</h3>
          <a class="ui-action-link" :href="`mailto:${supportEmail}`">{{ supportEmail }}</a>
        </aside>
      </div>
      <div class="faq-list" data-reveal>
        <div
          v-for="{ question, answer, link } in site.faq"
          :key="question"
          class="faq-answer"
          data-reveal-item
        >
          <h3>{{ question }}</h3>
          <p>{{ answer }}</p>
          <LandingTrialLink placement="faq" v-if="link?.path === '/sign-up'" class="text-action">
            {{ link.label }}
          </LandingTrialLink>
          <NuxtLink v-else-if="link" :to="link.path" class="text-action">
            {{ link.label }}
          </NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>
