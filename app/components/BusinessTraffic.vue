<script setup lang="ts">
import type { websiteTraffic } from '~~/server/utils/website-traffic'
const props = defineProps<{ days: number }>()
const { data, pending, error, refresh } = useDashboardFetch<
  Awaited<ReturnType<typeof websiteTraffic>>
>('/api/internal/website-traffic', { server: false, query: { days: props.days } })
</script>
<template>
  <section class="border-t border-casepacket-rule pt-5">
    <h3>Public website traffic</h3>
    <p v-if="pending || (!data && !error)" role="status">Loading Google Analytics…</p>
    <p v-else-if="error || data?.status === 'unavailable'" role="alert">
      Google Analytics could not load. Check the reporting credentials and property access.
      <button class="ui-action-link" @click="refresh()">Retry</button>
    </p>
    <p v-else-if="data?.status === 'unconfigured'">
      Google Analytics reporting is disconnected. Configure read access on the server to see visits
      and trial clicks.
    </p>
    <template v-else-if="data?.status === 'ready'">
      <p>
        GA4 sessions across all account types for the last {{ days }} days in the property time
        zone. Demo and click columns count sessions containing the event.
      </p>
      <p v-if="data.limited">Google limited this report. Some rows may be grouped or missing.</p>
      <p v-if="!data.channels.length">No sessions reported for this period.</p>
      <template v-else>
        <div class="ui-table-scroll mt-3" tabindex="0">
          <table class="ui-table" aria-label="Website session activity">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Sessions</th>
                <th>Used a demo</th>
                <th>Clicked trial</th>
                <th>Click rate</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in data.channels" :key="c.label">
                <th scope="row">{{ c.label }}</th>
                <td>{{ c.count }}</td>
                <td>{{ c.demos }}</td>
                <td>{{ c.clicks }}</td>
                <td>{{ businessRate(c.clicks, c.count) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="mt-4 grid gap-6 sm:grid-cols-2">
          <section
            v-for="list in [
              { title: 'Top entry pages', items: data.pages },
              { title: 'Campaigns', items: data.campaigns },
            ]"
            :key="list.title"
          >
            <h4 class="font-semibold">{{ list.title }} by sessions</h4>
            <ul class="divide-y divide-casepacket-rule">
              <li
                v-for="item in list.items"
                :key="item.label"
                class="flex justify-between gap-3 py-2"
              >
                <span class="wrap-anywhere">{{ item.label }}</span><strong>{{ item.count }}</strong>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </template>
  </section>
</template>
