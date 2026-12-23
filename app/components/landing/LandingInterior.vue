<script setup lang="ts">
import '~/assets/css/landing-shell.css'
import '~/assets/css/landing-interior.css'

defineProps<{ policy?: boolean }>()
</script>

<template>
  <div id="top" class="home-page inner-page">
    <a class="skip" :href="policy ? '#policy-content' : '#main'">
      {{ policy ? 'Skip to policy' : 'Skip to content' }}
    </a>
    <LandingSymbols />
    <LandingHomeHeader inner-page />
    <slot />
    <LandingHomeFooter inner-page />
  </div>
</template>
