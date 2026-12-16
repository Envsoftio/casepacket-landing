<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
</script>

<template>
  <section id="product-overview" class="casepacket-section" aria-labelledby="closing-title">
    <div class="frame">
      <div class="closing-card" data-motion-loop data-reveal>
        <h2 id="closing-title" aria-label="Prepare your next court bundle with CasePacket">
          <template
            v-for="word in 'Prepare your next court bundle with CasePacket'.split(' ')"
            :key="word"
          >
            <span aria-hidden="true" data-reveal-item>{{ word }}</span>{{ ' ' }}
          </template>
        </h2>
        <p>Try CasePacket on your computer. Your trial starts when you open the desktop app.</p>
        <LandingTrialLink class="action primary" data-magnetic>
          Start free 7-day trial
          <ArrowRight aria-hidden="true" />
        </LandingTrialLink>
      </div>
    </div>
  </section>
</template>
