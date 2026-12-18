<script setup lang="ts">
import supportEmail from '~/data/support-contact'
</script>

<template>
  <section id="product-overview" class="closing" aria-labelledby="closing-title">
    <h2 id="closing-title">Prepare your next court bundle with CasePacket.</h2>
    <div class="actions">
      <LandingTrialLink class="button solid"
        >Start free 7-day trial <svg aria-hidden="true"><use href="#arrow" /></svg
      ></LandingTrialLink>
      <a class="button outline" :href="`mailto:${supportEmail}`"
        >Contact us <svg aria-hidden="true"><use href="#arrow" /></svg
      ></a>
    </div>
  </section>
</template>
