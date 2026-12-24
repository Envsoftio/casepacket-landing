<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import { guideOffer } from '~~/content/site.json'
import type { GuideInsert } from '~~/shared/guides'

const props = defineProps<{ item: GuideInsert }>()

function openFeature() {
  const { gtag } = window as Window & { gtag?: (...args: unknown[]) => void }
  gtag?.('event', 'select_content', { content_type: 'guide_banner', content_id: props.item.href })
}
</script>

<template>
  <aside class="guide-trial" data-nosnippet :aria-label="item.title">
    <div class="trial-copy">
      <strong>{{ item.title }}</strong>
      <p>{{ item.body }}</p>
      <NuxtLink class="ui-prose-link" :to="item.href" no-prefetch @click="openFeature"
        >{{ item.link }} <ArrowRight :size="15" aria-hidden="true"
      /></NuxtLink>
    </div>
    <div class="sketch" aria-hidden="true">
      <svg
        viewBox="0 0 220 130"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="1.6"
      >
        <ellipse cx="110" cy="116" rx="95" ry="6" fill="var(--border)" />
        <g v-if="item.href === '/pdf-pagination-software/'">
          <g
            v-for="i in 3"
            :key="i"
            :transform="'translate(' + (i * 45 - 27) + ' ' + (i * 9 - 5) + ')'"
          >
            <rect width="86" height="92" rx="5" class="sheet" />
            <path d="M13 18H59M13 28H73M13 38H68M13 48H43" class="ink" />
            <text x="64" y="81">{{ i }}</text>
          </g>
        </g>
        <g v-else-if="item.href === '/legal-chronology-software/'">
          <path d="M10 101H210" stroke="currentColor" />
          <g v-for="i in 3" :key="i" :transform="'translate(' + (i * 66 - 47) + ' 16)'">
            <rect width="50" height="66" rx="5" class="sheet" />
            <path d="M10 16H30M10 26H40M10 36H40M10 46H27" class="ink" />
            <circle cx="25" cy="85" r="5" fill="currentColor" />
          </g>
        </g>
        <g v-else-if="item.href === '/pdf-compression/'">
          <g
            v-for="i in 2"
            :key="i"
            :transform="i === 1 ? 'translate(22 6)' : 'translate(143 46) scale(.63)'"
          >
            <rect width="86" height="108" rx="5" class="sheet" />
            <path d="M13 18H59M13 28H73M13 38H68M13 48H43M13 58H73" class="ink" />
            <circle cx="60" cy="83" r="14" stroke="currentColor" />
            <circle cx="60" cy="83" r="10" stroke="currentColor" />
            <path d="m55 83 4 4 6-8" stroke="currentColor" />
          </g>
          <path d="M114 80H136L129 73M136 80L129 87" stroke="currentColor" />
        </g>
        <g
          v-else-if="
            item.href === '/court-bundle-software/' || item.href === '/legal-document-management/'
          "
        >
          <path d="M34 112V21Q34 14 41 14H88L100 27H177Q184 27 184 34V112Z" fill="currentColor" />
          <g
            v-for="i in 3"
            :key="i"
            :transform="'translate(' + (i * 7 + 34) + ' ' + (i * 9 + 11) + ')'"
          >
            <rect width="116" height="77" rx="4" class="sheet" />
            <path d="M18 16H72M18 26H98M18 36H90" class="ink" />
            <rect
              v-if="item.href === '/court-bundle-software/'"
              x="116"
              :y="i * 12"
              width="14"
              height="16"
              rx="3"
              fill="var(--success)"
            />
          </g>
          <path
            v-if="item.href === '/legal-document-management/'"
            d="M34 116L20 60H199L184 116Z"
            fill="var(--brand-soft)"
            stroke="currentColor"
          />
          <path v-else d="M44 34V111M48 34V111" stroke="currentColor" stroke-width="3" />
        </g>
        <g v-else>
          <rect x="69" y="6" width="107" height="110" rx="6" class="sheet" />
          <path d="M86 24H123M86 36H159M86 48H148M86 72H159M86 84H153M86 96H126" class="ink" />
          <g v-if="item.href === '/pdf-indexing-bookmarks/'">
            <rect x="20" y="22" width="79" height="80" rx="6" class="sheet" />
            <rect x="24" y="28" width="70" height="21" rx="3" fill="var(--brand-soft)" />
            <path
              d="M31 36l4 4 4-4M46 38H85M44 54H74M44 63H65M31 74l4 4-4 4M45 78H82M45 90H69"
              stroke="currentColor"
            />
            <path d="M139 5H156V35L147 28L139 35Z" fill="currentColor" />
          </g>
          <g v-else-if="item.href === '/local-ai-legal-document-review/'">
            <path d="M92 60H158M92 60L59 42" stroke="currentColor" stroke-width="3" />
            <rect x="11" y="24" width="64" height="24" fill="currentColor" rx="5" />
            <path d="M23 36H62" stroke="var(--brand-contrast)" />
          </g>
          <g v-else>
            <path
              d="M77 4H57V24M165 4H186V24M57 99V119H77M186 99V119H165"
              stroke="currentColor"
              stroke-width="3"
            />
            <rect
              x="83"
              y="51"
              width="48"
              height="18"
              rx="3"
              fill="var(--success-soft)"
              stroke="var(--success)"
            />
            <path
              d="M89 60H124"
              stroke="var(--success)"
              stroke-width="4"
              stroke-dasharray="4 3 2 3 6 3"
            />
            <path d="M139 60H159" class="ink" />
          </g>
        </g>
      </svg>
      <div v-if="item.papers?.length" class="labels">
        <span v-for="paper in item.papers" :key="paper">{{ paper }}</span>
      </div>
    </div>
    <div class="terms">
      <div>
        <strong>{{ guideOffer.label }}</strong><small>{{ guideOffer.note }}</small>
      </div>
      <LandingTrialLink placement="guide_banner" content-type="guide_banner" class="button solid"
        >{{ guideOffer.button }} <ArrowRight aria-hidden="true"
      /></LandingTrialLink>
    </div>
  </aside>
</template>
<style scoped>
.guide-trial {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 31%;
  align-items: center;
  gap: 0.75rem 1.4rem;
  background: var(--cool);
  border-radius: var(--radius-lg);
  padding: 1.125rem 1.35rem;
  margin-block: 2rem;
  overflow-wrap: anywhere;
  color: var(--text);
}
.trial-copy strong,
.terms strong {
  display: block;
  font-size: var(--type-20);
  line-height: 1.3;
  letter-spacing: var(--heading-tracking);
}
.trial-copy p {
  font-size: var(--type-16);
  line-height: 1.55;
  margin: 0.5rem 0;
  color: var(--text-muted);
}
.trial-copy a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--link);
  font-size: var(--type-14);
  font-weight: 700;
}
.sketch {
  color: var(--link);
}
.sketch svg {
  width: 100%;
  height: 116px;
  stroke: none;
}
.sheet {
  fill: var(--surface-raised);
  stroke: var(--border-strong);
}
.ink {
  stroke: var(--border-strong);
  stroke-width: 2.5;
}
text {
  font: 700 12px var(--code);
  fill: currentColor;
}
.labels {
  font-size: var(--type-12);
  line-height: 1.45;
  font-weight: 600;
  color: var(--text-muted);
}
.labels span {
  display: block;
  border-left: 3px solid var(--link);
  padding-left: 6px;
  margin-top: 3px;
}
.terms {
  grid-column: 1/-1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  border-top: 1px solid var(--border);
  padding-top: 0.75rem;
}
.terms strong {
  font-size: var(--type-24);
  color: var(--link);
}
.terms small {
  font-size: var(--type-13);
  color: var(--text-muted);
}
.terms a {
  font-size: var(--type-16);
  min-height: 46px;
  text-align: center;
}
.terms a:hover {
  background: light-dark(#1147c8, var(--brand-hover));
  color: var(--brand-contrast);
}
.guide-trial a:focus-visible {
  outline: 3px solid var(--ring);
  outline-offset: 4px;
}
@media (max-width: 640px) {
  .guide-trial {
    grid-template-columns: 1fr;
    gap: 0.65rem;
    padding: 1rem;
  }
  .trial-copy strong {
    font-size: var(--type-18);
  }
  .trial-copy p {
    font-size: var(--type-14);
    margin: 0.375rem 0;
  }
  .sketch {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.5rem;
  }
  .sketch svg {
    width: 42%;
    height: 72px;
    flex-shrink: 0;
  }
  .terms {
    display: grid;
    grid-template-columns: 1fr;
    text-align: center;
    padding-top: 0.625rem;
    gap: 0.5rem;
  }
  .terms strong {
    font-size: var(--type-20);
  }
}
</style>
