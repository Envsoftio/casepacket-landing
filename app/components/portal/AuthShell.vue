<script setup lang="ts">
import '~/assets/css/portal.css'
</script>

<template>
  <div class="portal-auth">
    <main class="portal-auth-main">
      <header class="auth-toolbar">
        <NuxtLink to="/" class="auth-mobile-brand">
          <BrandLogo />
        </NuxtLink>
        <ThemeToggle />
      </header>
      <div class="auth-card">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="auth-footer">
        <slot name="footer" />
      </footer>
    </main>

    <aside class="auth-brand-panel" aria-labelledby="auth-brand-heading">
      <NuxtLink to="/" class="auth-desktop-brand">
        <BrandLogo />
      </NuxtLink>
      <div class="auth-brand-content">
        <slot name="brand-copy">
          <p class="portal-eyebrow">CasePacket account</p>
          <h2 id="auth-brand-heading">Your account, in one place.</h2>
          <p class="auth-brand-description">
            Manage your account and the chambers or firms you belong to.
          </p>
        </slot>
        <PortalSignInWorkflow />
      </div>
    </aside>
  </div>
</template>

<style src="../../assets/css/auth.css"></style>
