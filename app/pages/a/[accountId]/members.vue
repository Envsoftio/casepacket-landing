<script setup lang="ts">
import { Users, Mail, UserPlus, Pencil } from '@lucide/vue'
import {
  DialogRoot,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from 'reka-ui'
import { parseApiError } from '~/utils/api-error'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Members', 'Manage invitations and member roles for your chamber or firm.')
const route = useRoute()
const accountId = computed(() => String(route.params.accountId))
type Member = { user_id: string; name: string; email: string; role: string; created_at: number }
type Invitation = {
  id: string
  invitee_email: string
  invited_role: string
  invitation_type: string
  invitation_status: string
  expires_at: number
}
type Data = {
  account: { name: string; role: string }
  members: Member[]
  invitations: Invitation[]
  firmTrial: { daysLeft: number | null; participants: { id: string; name: string }[] }
  allowedInviteRoles: string[]
}
const {
  data,
  error: loadError,
  pending,
  refresh,
} = useDashboardFetch<Data>(() => `/api/membership/accounts/${accountId.value}/members`)
const editingName = ref(false)
const firmName = ref('')
function editFirmName(name: string) {
  firmName.value = name
  editingName.value = true
  nextTick(() => document.getElementById('rename-firm')?.focus())
}
async function renameFirm() {
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    await $fetch(`/api/membership/accounts/${accountId.value}/name`, {
      method: 'PATCH',
      body: { name: firmName.value },
    })
    editingName.value = false
    success.value = 'Chamber or firm renamed.'
    await refresh()
    await refreshNuxtData('portal-context')
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
const email = ref('')
const role = ref('member')
const busy = ref(false)
const error = ref('')
const success = ref('')
const uncertain = ref(false)
const licenceSeats = useTemplateRef('licenceSeats')
const selected = ref<Member | null>(null)
const nextRole = ref('member')
async function problem(cause: unknown) {
  const parsed = parseApiError(cause)
  if (parsed.ambiguous) {
    uncertain.value = true
    try {
      await refresh()
    } catch {
      /* Keep actions blocked until a fresh read succeeds. */
    }
    return `${parsed.text} Review the current members and invitations before another change.`
  }
  return parsed.text
}
async function checkCurrentState() {
  await refresh()
  if (!loadError.value) uncertain.value = false
}
async function invite() {
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    const result = await $fetch<{ delivery: string }>(
      `/api/membership/accounts/${accountId.value}/invitations`,
      { method: 'POST', body: { email: email.value, role: role.value } },
    )
    email.value = ''
    success.value =
      result.delivery === 'sent'
        ? 'Invitation sent.'
        : 'Invitation saved, but the email could not be sent. Revoke it and try again later.'
    await refresh()
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
async function revoke(id: string) {
  success.value = ''
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/membership/accounts/${accountId.value}/invitations/${id}/revoke`, {
      method: 'POST',
    })
    success.value = 'Invitation revoked.'
    await refresh()
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
function review(member: Member) {
  selected.value = member
  nextRole.value = member.role
  error.value = ''
  success.value = ''
}
async function changeRole() {
  if (!selected.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/membership/accounts/${accountId.value}/members/${selected.value.user_id}`, {
      method: 'PATCH',
      body: { role: nextRole.value },
    })
    success.value = 'Role updated.'
    selected.value = null
    await refresh()
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
async function removeMember() {
  if (!selected.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/membership/accounts/${accountId.value}/members/${selected.value.user_id}`, {
      method: 'DELETE',
    })
    success.value = 'Member removed.'
    selected.value = null
    await Promise.all([refresh(), licenceSeats.value?.refresh()])
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
async function transfer() {
  if (!selected.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ delivery: string }>(
      `/api/membership/accounts/${accountId.value}/transfers`,
      { method: 'POST', body: { userId: selected.value.user_id } },
    )
    success.value =
      result.delivery === 'sent'
        ? 'Transfer request sent. You remain owner until they accept.'
        : 'Transfer request saved, but the email could not be sent. Revoke it and try again later.'
    selected.value = null
    await refresh()
  } catch (cause) {
    error.value = await problem(cause)
  } finally {
    busy.value = false
  }
}
const assignable = computed(() =>
  data.value?.account.role === 'owner' ? ['admin', 'billing_manager', 'member'] : ['member'],
)
</script>
<template>
  <NuxtLayout
    :loading="!data && !loadError"
    :pending="pending"
    name="portal"
    :title="data ? 'Members' : 'Members unavailable'"
    :description="data ? 'Invite colleagues and manage their roles.' : undefined"
  >
    <div class="portal-content customer-page">
      <template v-if="data">
        <p v-if="error" class="portal-error mt-6" role="alert">{{ error }}</p>
        <button v-if="uncertain" class="portal-link mt-4 block" @click="checkCurrentState">
          Check current state
        </button>
        <p v-if="success" class="portal-notice mt-6" role="status">{{ success }}</p>
        <div class="customer-detail-grid">
          <div class="customer-main-stack">
            <section class="min-w-0" aria-labelledby="current-members-heading">
              <header class="member-heading">
                <h2 id="current-members-heading" class="title-3">
                  <Users :size="20" aria-hidden="true" />Current members
                </h2>
                <div class="member-actions">
                  <a class="ui-action-link invite-jump" href="#invite-email"
                    ><UserPlus :size="16" aria-hidden="true" />Invite member</a
                  >
                  <button
                    v-if="!editingName"
                    class="ui-action-link"
                    @click="editFirmName(data.account.name)"
                  >
                    <Pencil :size="15" aria-hidden="true" />Rename chamber or firm
                  </button>
                </div>
              </header>
              <form
                v-if="editingName"
                class="member-rename max-w-lg space-y-3"
                @submit.prevent="renameFirm"
              >
                <PortalAuthField
                  id="rename-firm"
                  v-model="firmName"
                  label="Chamber or firm name"
                  minlength="2"
                  maxlength="100"
                  required
                />
                <button type="submit" class="portal-button mr-3" :disabled="busy || uncertain">
                  Save name
                </button>
                <button
                  type="button"
                  class="portal-link"
                  :disabled="busy"
                  @click="editingName = false"
                >
                  Cancel
                </button>
              </form>

              <div class="ui-table-scroll mt-3" tabindex="0">
                <table
                  class="ui-table member-table text-sm"
                  aria-labelledby="current-members-heading"
                >
                  <thead class="bg-casepacket-tint text-casepacket-muted">
                    <tr>
                      <th class="p-3">Member</th>
                      <th class="p-3">Role</th>
                      <th class="member-joined-column p-3">Joined</th>
                      <th class="p-3">Action</th>
                    </tr>
                  </thead>
                  <TransitionGroup tag="tbody" name="motion-row">
                    <tr
                      v-for="member in data.members"
                      :key="member.user_id"
                      class="border-t border-casepacket-rule"
                    >
                      <td class="p-3">
                        <div class="member-identity">
                          <span class="ui-avatar" aria-hidden="true">
                            {{
                              member.name
                                .trim()
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0])
                                .join('')
                                .toUpperCase()
                            }}
                          </span>
                          <div class="min-w-0">
                            <strong class="block">{{ member.name }}</strong>
                            <span class="ui-table__detail wrap-anywhere">{{ member.email }}</span>
                            <span class="member-joined-inline ui-table__detail">
                              Joined
                              <NuxtTime
                                time-zone="Asia/Kolkata"
                                locale="en-IN"
                                :datetime="member.created_at"
                                date-style="medium"
                              />
                            </span>
                          </div>
                        </div>
                      </td>
                      <td class="p-3">
                        <span
                          class="ui-badge capitalize"
                          :class="{
                            'ui-status--info': member.role === 'owner' || member.role === 'admin',
                          }"
                          >{{ member.role.replace('_', ' ') }}</span
                        >
                      </td>
                      <td class="member-joined-column p-3">
                        <NuxtTime
                          time-zone="Asia/Kolkata"
                          locale="en-IN"
                          :datetime="member.created_at"
                          date-style="medium"
                        />
                      </td>
                      <td class="p-3">
                        <button
                          class="ui-button ui-button--secondary ui-button--sm"
                          v-if="
                            member.role !== 'owner' &&
                            (data.account.role === 'owner' || member.role === 'member')
                          "
                          :aria-label="`Review ${member.name} (${member.email})`"
                          @click="review(member)"
                        >
                          Review
                        </button>
                        <span v-else class="text-sm text-casepacket-muted">View only</span>
                      </td>
                    </tr>
                  </TransitionGroup>
                </table>
              </div>
            </section>
            <section aria-labelledby="pending-invitations-heading">
              <h2 id="pending-invitations-heading" class="title-3">
                <Mail :size="20" aria-hidden="true" />Pending invitations
              </h2>
              <div v-if="!data.invitations.length" class="mt-4 text-sm text-casepacket-muted">
                No pending invitations.
              </div>
              <div
                v-for="invitation in data.invitations"
                :key="invitation.id"
                class="flex flex-wrap items-center justify-between gap-3 border-b border-casepacket-rule py-4 text-sm"
              >
                <span
                  ><strong class="block">{{ invitation.invitee_email }}</strong
                  ><span class="text-casepacket-muted"
                    >{{
                      invitation.invitation_type === 'transfer'
                        ? 'Ownership transfer'
                        : `Invitation to join as ${invitation.invited_role.replace('_', ' ')}`
                    }}
                    · expires
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="invitation.expires_at"
                      date-style="medium"
                  /></span>
                  <span class="ui-badge ui-status--info ml-2 capitalize">{{
                    invitation.invitation_status
                  }}</span> </span
                ><button
                  class="portal-link"
                  :disabled="busy || uncertain"
                  v-if="invitation.invitation_type !== 'transfer' || data.account.role === 'owner'"
                  :aria-label="`Revoke invitation for ${invitation.invitee_email}`"
                  @click="revoke(invitation.id)"
                >
                  Revoke
                </button>
              </div>
              <NuxtLink :to="`/a/${accountId}/activity`" class="ui-action-link mt-4"
                >View activity log</NuxtLink
              >
            </section>
            <LicenceSeats ref="licenceSeats" :account-id="accountId" />
          </div>
          <aside class="customer-side-stack">
            <form @submit.prevent="invite">
              <h2 class="title-3"><UserPlus :size="20" aria-hidden="true" />Invite member</h2>
              <label for="invite-email" class="portal-label mt-5">Email address</label
              ><CasePacketField
                ><input
                  id="invite-email"
                  v-model="email"
                  type="email"
                  class="portal-input"
                  required /></CasePacketField
              ><label for="invite-role" class="portal-label mt-5">Role</label
              ><CasePacketSelect
                id="invite-role"
                v-model="role"
                class="portal-input"
                :options="data.allowedInviteRoles"
              />
              <p class="mt-4 text-xs leading-5 text-casepacket-muted">
                Invitations expire after seven days.
              </p>
              <button
                class="ui-button ui-button--primary mt-5 w-full"
                :disabled="busy || uncertain"
              >
                {{ busy ? 'Working…' : 'Send invitation' }}
              </button>
            </form>
            <div v-if="data.firmTrial.daysLeft !== null" class="member-trial">
              <PortalFirmTrialParticipants :summary="data.firmTrial" />
            </div>
          </aside>
        </div>
        <DialogRoot :open="Boolean(selected)" @update:open="selected = $event ? selected : null"
          ><DialogPortal
            ><DialogOverlay class="ui-overlay customer-member-overlay" /><DialogContent
              v-if="selected"
              class="portal-member-dialog ui-dialog customer-member-dialog"
              ><DialogTitle class="font-heading text-xl font-semibold"
                >Review {{ selected.name }}</DialogTitle
              ><DialogDescription class="mt-2 text-sm text-casepacket-muted"
                >Current role: {{ selected.role.replace('_', ' ') }}. Changes take effect
                immediately.</DialogDescription
              >
              <p v-if="error" role="alert" class="portal-error mt-4">{{ error }}</p>
              <button v-if="uncertain" class="portal-link mt-4" @click="checkCurrentState">
                Check current state</button
              ><template v-if="data.account.role === 'owner' && selected.role !== 'owner'"
                ><label for="next-role" class="portal-label mt-6">New role</label
                ><CasePacketSelect
                  id="next-role"
                  v-model="nextRole"
                  class="portal-input"
                  :options="assignable"
                /><button
                  class="ui-button ui-button--primary mt-4"
                  :disabled="busy || uncertain || nextRole === selected.role"
                  @click="changeRole"
                >
                  Save role
                </button></template
              >
              <div
                v-if="data.account.role === 'owner' && selected.role !== 'owner'"
                class="ui-callout ui-status--warning mt-5"
              >
                <h3 class="font-semibold">Transfer ownership</h3>
                <p class="mt-2 text-sm text-casepacket-muted">
                  They become owner when they accept. You become an admin. Sign in again if
                  prompted.
                </p>
                <button
                  class="ui-button ui-button--danger mt-4"
                  :disabled="busy || uncertain"
                  @click="transfer"
                >
                  Request transfer
                </button>
              </div>
              <div class="ui-callout ui-status--warning mt-5">
                <p class="text-sm text-casepacket-muted">
                  Removing this member ends their access to the chamber or firm.
                </p>
                <button
                  class="ui-button ui-button--danger mt-4"
                  :disabled="busy || uncertain"
                  @click="removeMember"
                >
                  Remove member
                </button>
              </div>
              <button class="ui-button ui-button--secondary mt-5" @click="selected = null">
                Close
              </button></DialogContent
            ></DialogPortal
          ></DialogRoot
        >
      </template>
      <div v-else role="alert">
        <p class="mt-3">
          {{
            loadError?.statusCode === 403
              ? 'Your role cannot manage membership.'
              : 'This chamber or firm is unavailable to you.'
          }}
        </p>
        <NuxtLink :to="`/a/${accountId}/overview`" class="ui-action-link mt-4">
          Return to workspace home
        </NuxtLink>
      </div>
    </div>
  </NuxtLayout>
</template>
