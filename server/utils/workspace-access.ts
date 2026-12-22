import type { Client } from '@libsql/client'
import type { AccountRole } from './customer-account'
import { currentLicenceTerm, readLicenceSeats } from './licence-terms.ts'
import { getFirmTrialSummary, getLicenceTrial, workspaceTrialAccess } from './licence-trials.ts'

export async function workspaceDesktopAccess(
  db: Client,
  account: { id: string; accountType: string; role: AccountRole },
  userId: string,
  now: number,
) {
  const firm = account.accountType === 'organisation'
  const term = await currentLicenceTerm(db, account.id, now)
  // Match desktop activation: a current term takes precedence even without a usable seat.
  if (term) {
    const [seat] = firm ? await readLicenceSeats(db, account.id, userId, false) : []
    const hasSeat = firm
      ? seat?.position != null && seat.position <= term.seatQuantity
      : account.role === 'owner'
    return {
      licenceTerm: { endsAt: term.endsAt, hasSeat },
      licenceEnded: false,
      trial: null,
      firmTrial: null,
      trialAccess: null,
      canActivateDesktopTrial: false,
      canActivateDesktop: hasSeat,
    }
  }

  const [firmTrial, personalTrial, access, previous] = await Promise.all([
    firm ? getFirmTrialSummary(db, account.id, now) : null,
    !firm && account.role === 'owner' ? getLicenceTrial(db, account.id, now) : null,
    workspaceTrialAccess(db, account.id, userId, now),
    db.execute({
      sql: `SELECT 1 FROM licence_term t WHERE t.account_id=? AND t.starts_at<=?
        AND (t.ends_at<=? OR t.revoked_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM licence_term revision WHERE revision.supersedes_id=t.id)
        LIMIT 1`,
      args: [account.id, now, now],
    }),
  ])
  const trial = firmTrial?.trial ?? personalTrial
  const licenceEnded = previous.rows.length > 0 && trial?.status !== 'active' && !access.canStart
  const canActivateDesktopTrial = access.canStart || access.canJoin
  const showTrial =
    !licenceEnded && access.eligible && (access.expiresAt !== null || access.canStart)
  return {
    licenceTerm: null,
    licenceEnded,
    trial: showTrial ? trial : null,
    firmTrial: showTrial && access.expiresAt !== null ? firmTrial : null,
    trialAccess: access,
    canActivateDesktopTrial,
    canActivateDesktop:
      canActivateDesktopTrial || (access.participant && trial?.status === 'active'),
  }
}
