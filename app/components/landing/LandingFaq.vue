<script setup lang="ts">
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'
</script>

<template>
  <section id="faq" class="faq" aria-labelledby="faq-heading">
    <div class="story">
      <h2 id="faq-heading">Frequently asked questions</h2>
      <p>Have another question?</p>
      <a :href="`mailto:${supportEmail}`" class="text-link ui-data-link">
        {{ supportEmail }}
        <svg aria-hidden="true"><use href="#arrow" /></svg>
      </a>
    </div>
    <div class="questions">
      <details v-for="{ question, answer, link } in site.faq" :key="question">
        <summary>
          {{ question }}
          <svg aria-hidden="true"><use href="#plus" /></svg>
        </summary>
        <p>
          {{ answer }}
          <LandingTrialLink placement="faq" v-if="link?.path === '/sign-up'" class="ui-prose-link">
            {{ link.label }}
          </LandingTrialLink>
          <a v-else-if="link" :href="link.path" class="ui-prose-link">{{ link.label }}</a>
        </p>
      </details>
    </div>
  </section>
</template>
