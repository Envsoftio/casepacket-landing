<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
</script>

<template>
  <section id="product-overview" class="casepacket-section" aria-labelledby="closing-title">
    <div class="frame">
      <div class="closing-card">
        <h2 id="closing-title">Prepare your next court bundle with CasePacket</h2>
        <p>Try CasePacket on your computer. Your trial starts when you open the desktop app.</p>
        <NuxtLink class="action primary" to="/sign-up">
          Start free 7-day trial
          <ArrowRight aria-hidden="true" />
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
