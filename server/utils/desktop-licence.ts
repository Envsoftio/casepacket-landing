import { randomUUID } from 'node:crypto'
import type { Client, Transaction } from '@libsql/client'
import { runLicenceWrite } from './licence-write.ts'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'
import { applicationFailure } from './application-error.ts'
import { signDesktopGrant, signingKey } from './desktop-trial-activation.ts'
import {
  activeLicenceSeat,
  assignLicenceSeat,
  currentLicenceTerm,
  seatWithinCapacity,
} from './licence-terms.ts'
import { workspaceTrialAccess, trialDuration } from './licence-trials.ts'
import { registerComputer, verifyComputerChallenge } from './licence-computers.ts'

const hourMs = 60 * 60 * 1000
const dayMs = 24 * hourMs

function offlineDays() {
  const days = Number(casePacketEnv('LICENCE_OFFLINE_DAYS') ?? 14)
  if (!Number.isInteger(days) || days < 1 || days > 365) applicationFailure(503)
  return days
}

async function charge(tx: Transaction, scope: 'account' | 'user', id: string, window: number) {
  const limit = scope === 'user' ? 60 : 1_200
  const {
    rows: [row],
  } = await tx.execute({
    sql: `INSERT INTO request_limit (scope,subject_id,window_start,request_count)
      VALUES (?,?,?,1) ON CONFLICT(scope,subject_id,window_key) DO UPDATE SET
        request_count=CASE WHEN window_start=excluded.window_start THEN MIN(request_count+1,?) ELSE 1 END,
        window_start=excluded.window_start RETURNING request_count`,
    args: ['desktop_licence_' + scope, id, window, limit + 1],
  })
  return Number(row?.request_count) <= limit
}

export async function issueDesktopLicence(
  db: Client,
  accountId: string,
  userId: string,
  action: 'activate' | 'refresh',
  computer: unknown,
  now = Date.now(),
) {
  return runLicenceWrite(db, async (tx) => {
    const {
      rows: [membership],
    } = await tx.execute({
      sql: `SELECT m.role,a.account_type FROM account_membership m JOIN customer_account a ON a.id=m.account_id
        WHERE m.account_id=? AND m.user_id=?`,
      args: [accountId, userId],
    })
    if (!membership) applicationFailure(403)
    const window = Math.floor(now / hourMs) * hourMs
    if (
      !(await charge(tx, 'user', userId, window)) ||
      !(await charge(tx, 'account', accountId, window))
    ) {
      await tx.commit()
      applicationFailure(429)
    }

    const proof = await verifyComputerChallenge(tx, accountId, userId, computer, now)
    const term = await currentLicenceTerm(tx, accountId, now)
    let deadline: number
    let assignmentId: string | undefined
    let assignmentGeneration: number | undefined
    let kind: 'trial' | 'licence'
    let startsTrial = false
    let joinsFirmTrial = false
    const refuse = async (
      status:
        | 'no_seat'
        | 'assignment_removed'
        | 'term_ended'
        | 'trial_ended'
        | 'computer_limit'
        | 'trial_full',
    ) => {
      await tx.commit()
      return { status, serverTime: now }
    }

    if (term) {
      if (membership.account_type === 'personal' && membership.role === 'owner') {
        // End the previous owner's assignment when ownership changes, then allocate the personal seat.
        await tx.execute({
          sql: `UPDATE licence_seat_assignment SET ended_at=?,generation=generation+1
            WHERE account_id=? AND user_id!=? AND ended_at IS NULL`,
          args: [now, accountId, userId],
        })
        if (!(await activeLicenceSeat(tx, accountId, userId))) {
          await assignLicenceSeat(tx, accountId, userId, userId, term.seatQuantity, now)
        }
      }
      const seat = await activeLicenceSeat(tx, accountId, userId)
      if (!seat || (membership.account_type === 'personal' && membership.role !== 'owner')) {
        const history = await tx.execute({
          sql: 'SELECT 1 FROM licence_seat_assignment WHERE account_id=? AND user_id=? LIMIT 1',
          args: [accountId, userId],
        })
        return await refuse(history.rows.length ? 'assignment_removed' : 'no_seat')
      }
      if (!(await seatWithinCapacity(tx, accountId, seat.id, term.seatQuantity))) {
        return await refuse('no_seat')
      }
      kind = 'licence'
      assignmentId = seat.id
      assignmentGeneration = seat.generation
      deadline = Math.min(now + offlineDays() * dayMs, term.endsAt)
    } else {
      const trial = await workspaceTrialAccess(tx, accountId, userId, now)
      if (!trial.eligible || (action === 'refresh' && trial.expiresAt === null)) {
        const priorTerm = await tx.execute({
          sql: 'SELECT 1 FROM licence_term WHERE account_id=? LIMIT 1',
          args: [accountId],
        })
        return await refuse(priorTerm.rows.length ? 'term_ended' : 'no_seat')
      }
      if (trial.expiresAt !== null && trial.expiresAt <= now) return await refuse('trial_ended')
      if (trial.full) return await refuse('trial_full')
      if (trial.expiresAt === null && !trial.canStart) return await refuse('trial_ended')
      if (action === 'refresh' && !trial.participant) return await refuse('no_seat')
      kind = 'trial'
      deadline = trial.expiresAt ?? now + trialDuration
      startsTrial = trial.expiresAt === null
      joinsFirmTrial = membership.account_type === 'organisation' && !trial.participant
    }

    const iat = Math.floor(now / 1000)
    const exp = Math.floor(deadline / 1000)
    if (exp <= iat) return await refuse(kind === 'trial' ? 'trial_ended' : 'term_ended')
    const refreshAfter = Math.max(iat, Math.min(iat + 86400, exp - 3 * 86400))
    const registration = await registerComputer(
      tx,
      accountId,
      userId,
      assignmentId,
      proof,
      now,
      refreshAfter * 1000,
      kind === 'trial' && action === 'activate',
    )
    if (!registration) return await refuse('computer_limit')
    if (startsTrial) {
      await tx.execute({
        sql: 'INSERT INTO licence_trial (account_id,started_by_user_id,started_at,expires_at) VALUES (?,?,?,?)',
        args: [accountId, userId, now, deadline],
      })
      await tx.execute({
        sql: `INSERT INTO audit_event (id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
          VALUES (?,?,?,'licence_trial.start','licence_trial',?,?,?)`,
        args: [
          randomUUID(),
          accountId,
          userId,
          accountId,
          JSON.stringify({ expiresAt: deadline }),
          now,
        ],
      })
    }
    if (joinsFirmTrial) {
      await tx.execute({
        sql: 'UPDATE account_membership SET trial_joined_at = ? WHERE account_id = ? AND user_id = ?',
        args: [now, accountId, userId],
      })
    }
    const grant = signDesktopGrant(signingKey(), 'casepacket-licence+jwt', {
      iss: 'casepacket-licensing',
      aud: 'casepacket-desktop',
      sub: userId,
      accountId,
      kind,
      jti: randomUUID(),
      iat,
      nbf: iat,
      exp,
      refreshAfter,
      assignmentGeneration,
      ...(term ? { termEndsAt: term.endsAt } : {}),
      installationKey: proof.thumbprint,
      version: 4,
    })
    await tx.commit()
    return {
      status: 'active' as const,
      grant,
      expiresAt: exp * 1000,
      serverTime: now,
      computerAdded: registration.added,
    }
  })
}
