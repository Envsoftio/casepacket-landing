<script setup lang="ts">
import {
  desktopDownloadPlatforms,
  isDesktopDownloadPlatform,
} from '~~/lib/desktop-download-platforms'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Installer downloads', 'Review CasePacket installer download requests.')

const route = useRoute()
const before = computed(() => route.query.before)
const { data, error, refresh, pending } = useDashboardFetch('/api/internal/downloads', {
  query: { before },
})

function platformLabel(platform: string) {
  return isDesktopDownloadPlatform(platform) ? desktopDownloadPlatforms[platform].label : platform
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Installer downloads"
    description="This history contains earlier installer requests. New requests are not recorded."
  >
    <div class="portal-content staff-page">
      <p v-if="pending && !data" role="status" class="mt-6 text-sm text-casepacket-muted">
        Loading downloads…
      </p>
      <div v-else-if="error" role="alert" class="portal-error mt-6">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link ml-2" @click="refresh()">Try again</button>
      </div>
      <template v-else-if="data">
        <div v-if="data.downloads.length" class="ui-table-scroll staff-table-wrap" tabindex="0">
          <table
            class="ui-table min-w-[520px]"
            role="table"
            aria-label="Installer download requests"
          >
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader" class="p-3">Customer</th>
                <th scope="col" role="columnheader" class="p-3">Platform</th>
                <th scope="col" role="columnheader" class="p-3">Version</th>
                <th scope="col" role="columnheader" class="p-3">Requested at</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="entry in data.downloads" :key="entry.id" role="row">
                <td role="cell">
                  <NuxtLink :to="`/internal/customers/${entry.userId}`" class="ui-data-link">
                    {{ entry.name }}
                  </NuxtLink>
                  <span class="ui-table__detail wrap-anywhere">{{ entry.email }}</span>
                </td>
                <td role="cell">
                  {{ platformLabel(entry.platform) }}
                </td>
                <td role="cell">
                  {{ entry.version }}
                </td>
                <td role="cell">
                  <NuxtTime
                    time-zone="Asia/Kolkata"
                    locale="en-IN"
                    :datetime="entry.requestedAt"
                    year="numeric"
                    month="short"
                    day="numeric"
                    hour="numeric"
                    minute="2-digit"
                    time-zone-name="short"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="mt-8 text-casepacket-muted">No earlier installer requests to show.</p>
        <nav
          v-if="before || data.nextCursor"
          class="ui-pagination mt-6"
          aria-label="Download history pages"
        >
          <NuxtLink v-if="before" to="/internal/downloads" class="ui-action-link"
            >Latest requests</NuxtLink
          >
          <NuxtLink
            v-if="data.nextCursor"
            :to="{ query: { before: data.nextCursor } }"
            class="ui-action-link"
          >
            Older requests
          </NuxtLink>
        </nav>
      </template>
    </div>
  </NuxtLayout>
</template>
