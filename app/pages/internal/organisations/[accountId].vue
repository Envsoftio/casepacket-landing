<script setup lang="ts">
import { ArrowLeft, Mail, UsersRound } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Organisation details',
  'Review an organisation and its members in the staff workspace.',
)

type Detail = {
  firmTrial: { daysLeft: number | null; participants: { id: string; name: string }[] }
  organisation: { id: string; name: string; createdAt: number }
  members: {
    lastUsed: number | null
    matters: number | null
    bundles: number | null
    partial: boolean
    userId: string
    name: string
    email: string
    role: string
    joinedAt: number
  }[]
  invitations: {
    id: string
    email: string
    role: string
    type: string
    status: string
    createdAt: number
    expiresAt: number
  }[]
}
const route = useRoute()
const accountId = computed(() => String(route.params.accountId))
const { data, error, refresh, pending } = useDashboardFetch<Detail>(
  () => `/api/internal/organisations/${encodeURIComponent(accountId.value)}`,
  { watch: [accountId] },
)
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    :title="data?.organisation.name || (error ? 'Organisation unavailable' : 'Organisation')"
  >
    <template v-if="data" #description>
      Organisation · Created
      <NuxtTime
        time-zone="Asia/Kolkata"
        locale="en-IN"
        :datetime="data.organisation.createdAt"
        date-style="medium"
      />
    </template>
    <div class="portal-content staff-page">
      <NuxtLink to="/internal/organisations" class="ui-action-link min-h-10"
        ><ArrowLeft :size="16" aria-hidden="true" />Organisations</NuxtLink
      >
      <div v-if="data" class="staff-detail-grid mt-4">
        <aside class="staff-summary staff-stack" aria-label="Organisation summary">
          <PortalFirmTrialParticipants :summary="data.firmTrial" />
          <div class="border-t border-casepacket-rule pt-5">
            <dl class="staff-summary-list">
              <div>
                <dt>Organisation</dt>
                <dd>{{ data.organisation.name }}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>
                  <NuxtTime
                    time-zone="Asia/Kolkata"
                    locale="en-IN"
                    :datetime="data.organisation.createdAt"
                    date-style="medium"
                  />
                </dd>
              </div>
            </dl>
          </div>
        </aside>
        <div class="staff-detail-main staff-stack">
          <StaffLicenceTerms :account-id="accountId" />
          <ComputersPanel :account-id="accountId" staff />
          <section class="ui-card" aria-labelledby="staff-org-members">
            <h2 id="staff-org-members" class="staff-title">
              <UsersRound :size="20" aria-hidden="true" /> Members
            </h2>
            <div class="firm-members staff-table-wrap mt-4">
              <table
                v-if="data.members.length"
                class="ui-table"
                aria-labelledby="staff-org-members"
              >
                <thead class="bg-casepacket-tint">
                  <tr>
                    <th scope="col" class="p-3">Member</th>
                    <th scope="col">Last used</th>
                    <th scope="col">Matters</th>
                    <th scope="col">Bundles</th>
                    <th scope="col" class="p-3">Role</th>
                    <th scope="col" class="p-3">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="member in data.members"
                    :key="member.userId"
                    class="border-t border-casepacket-rule"
                  >
                    <td class="p-3 font-semibold">
                      <NuxtLink class="ui-data-link" :to="`/internal/customers/${member.userId}`">{{
                        member.name
                      }}</NuxtLink>
                      <div class="font-normal text-sm text-casepacket-muted">
                        {{ member.email }}
                      </div>
                      <p v-if="member.partial" class="text-sm font-normal">
                        Counts since reporting began
                      </p>
                    </td>
                    <td data-label="Last used">
                      <NuxtTime
                        v-if="member.lastUsed != null"
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="member.lastUsed"
                        date-style="medium"
                      /><template v-else>Not reported yet</template>
                    </td>
                    <td data-label="Matters">{{ member.matters ?? 'Not reported yet' }}</td>
                    <td data-label="Bundles">{{ member.bundles ?? 'Not reported yet' }}</td>
                    <td data-label="Role">
                      <span class="ui-badge capitalize">{{ member.role.replace('_', ' ') }}</span>
                    </td>
                    <td data-label="Joined">
                      <NuxtTime
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="member.joinedAt"
                        date-style="medium"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
              <p v-else class="staff-list-empty">No members found.</p>
            </div>
          </section>
          <section class="ui-card" aria-labelledby="staff-org-invites">
            <h2 id="staff-org-invites" class="staff-title">
              <Mail :size="20" aria-hidden="true" /> Open invitations
            </h2>
            <p class="mt-2 text-sm text-casepacket-muted">
              Pending and expired invitations. The 100 most recent are shown.
            </p>
            <div class="ui-table-scroll staff-table-wrap mt-4" tabindex="0">
              <table
                v-if="data.invitations.length"
                class="ui-table min-w-[450px]"
                aria-labelledby="staff-org-invites"
              >
                <thead class="bg-casepacket-tint">
                  <tr>
                    <th scope="col" class="p-3">Invited email</th>
                    <th scope="col" class="p-3">Purpose</th>
                    <th scope="col" class="p-3">Status</th>
                    <th scope="col" class="p-3">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="invitation in data.invitations"
                    :key="invitation.id"
                    class="border-t border-casepacket-rule"
                  >
                    <td class="p-3">{{ invitation.email }}</td>
                    <td class="p-3">
                      {{
                        invitation.type === 'transfer'
                          ? 'Ownership transfer'
                          : `Membership · ${invitation.role.replace('_', ' ')}`
                      }}
                    </td>
                    <td class="p-3">
                      <span
                        class="ui-badge capitalize"
                        :class="{ 'ui-status--info': invitation.status === 'pending' }"
                        >{{ invitation.status }}</span
                      >
                    </td>
                    <td class="p-3">
                      <NuxtTime
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="invitation.expiresAt"
                        date-style="medium"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
              <p v-else class="staff-list-empty">No open invitations.</p>
            </div>
          </section>
        </div>
      </div>
      <div v-else-if="error" role="alert" class="mt-8">
        <p class="mt-3 text-casepacket-muted">{{ parseApiError(error).text }}</p>
        <button class="ui-button ui-button--primary mt-5" @click="refresh()">Try again</button>
      </div>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.firm-members {
  container-type: inline-size;
}
@container (max-width:740px) {
  .firm-members :is(table, tbody, tr) {
    display: block;
  }
  .firm-members thead {
    display: none;
  }
  .firm-members tr {
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .firm-members .ui-table td {
    display: block;
    block-size: auto;
    padding: 4px 0;
    white-space: normal;
    border: 0;
  }
  .firm-members td[data-label]::before {
    content: attr(data-label);
    display: inline-block;
    width: 38%;
    color: var(--text-muted);
  }
  .firm-members a {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
  }
}
</style>
