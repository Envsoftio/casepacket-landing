import { randomUUID } from 'node:crypto'
import type { Client, Transaction } from '@libsql/client'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'
import { applicationFailure } from './application-error.ts'
import { signDesktopGrant, signingKey } from './desktop-trial-activation.ts'
import {
  activeLicenceSeat,
  assignLicenceSeat,
  currentLicenceTerm,
  seatWithinCapacity,
} from './licence-terms.ts'
import { licenceTrialsEnabled, trialAlreadyUsed, trialDuration } from './licence-trials.ts'
import { registerComputer, verifyComputerChallenge } from './licence-computers.ts'

const dayMs = 24 * 60 * 60 * 1000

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
    sql: `INSERT INTO desktop_licence_request_limit (scope,subject_id,window_start,request_count)
      VALUES (?,?,?,1) ON CONFLICT(scope,subject_id) DO UPDATE SET
        request_count=CASE WHEN window_start=excluded.window_start THEN MIN(request_count+1,?) ELSE 1 END,
        window_start=excluded.window_start RETURNING request_count`,
    args: [scope, id, window, limit + 1],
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
  const tx = await db.transaction('write')
  try {
    const {
      rows: [membership],
    } = await tx.execute({
      sql: `SELECT m.role,a.account_type FROM account_membership m JOIN customer_account a ON a.id=m.account_id
        WHERE m.account_id=? AND m.user_id=?`,
      args: [accountId, userId],
    })
    if (!membership) applicationFailure(403)
    const window = Math.floor(now / (60 * 60 * 1000))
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
    const refuse = async (
      status: 'no_seat' | 'assignment_removed' | 'term_ended' | 'trial_ended' | 'computer_limit',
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
      const {
        rows: [trial],
      } = await tx.execute({
        sql: 'SELECT expires_at FROM licence_trial WHERE account_id=?',
        args: [accountId],
      })
      if (membership.role !== 'owner' || (!trial && action === 'refresh')) {
        const priorTerm = await tx.execute({
          sql: 'SELECT 1 FROM licence_term WHERE account_id=? LIMIT 1',
          args: [accountId],
        })
        return await refuse(priorTerm.rows.length ? 'term_ended' : 'no_seat')
      }
      if (trial && Number(trial.expires_at) <= now) return await refuse('trial_ended')
      if (
        !trial &&
        (!licenceTrialsEnabled() || (await trialAlreadyUsed(tx, userId, membership.account_type)))
      ) {
        return await refuse('trial_ended')
      }
      kind = 'trial'
      deadline = trial ? Number(trial.expires_at) : now + trialDuration
      startsTrial = !trial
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
  } finally {
    tx.close()
  }
}
