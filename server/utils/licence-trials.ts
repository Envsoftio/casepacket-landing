import type { Client, Row } from '@libsql/client'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'

export const trialDuration = 7 * 24 * 60 * 60 * 1000

export function licenceTrialsEnabled() {
  return (casePacketEnv('LICENCE_TRIALS_ENABLED') || 'true') === 'true'
}

function trialView(trial: Row | undefined, now: number) {
  if (!trial)
    return { status: 'available' as const, startedAt: null, expiresAt: null, access: null }
  const expiresAt = Number(trial.expires_at)
  const active = expiresAt > now
  return {
    status: active ? ('active' as const) : ('ended' as const),
    startedAt: Number(trial.started_at),
    expiresAt,
    access: active ? ('full' as const) : null,
  }
}

export async function getLicenceTrial(db: Client, accountId: string, now = Date.now()) {
  const { rows } = await db.execute({
    sql: 'SELECT started_at, expires_at FROM licence_trial WHERE account_id = ?',
    args: [accountId],
  })
  return trialView(rows[0], now)
}

type TrialReader = Pick<Client, 'execute'>

function matchInboxes() {
  return process.env.NODE_ENV === 'production' || casePacketEnv('TRIAL_PER_INBOX') !== 'false'
}

export async function personalTrialAlreadyUsed(db: TrialReader, userId: string) {
  const { rows } = await db.execute({
    sql: `SELECT 1 FROM licence_trial t
      JOIN user starter ON starter.id = t.started_by_user_id
      JOIN customer_account a ON a.id = t.account_id
      WHERE a.account_type = 'personal' AND (t.started_by_user_id = ? OR (
        ? = 1 AND starter.canonical_email =
          (SELECT canonical_email FROM user WHERE id = ?)
      )) LIMIT 1`,
    args: [userId, Number(matchInboxes()), userId],
  })
  return rows.length > 0
}

async function ownerHasAnotherFirmTrial(db: TrialReader, accountId: string) {
  const { rows } = await db.execute({
    sql: `SELECT 1 FROM account_membership owner
      JOIN user u ON u.id = owner.user_id
      JOIN user other ON other.id = u.id OR (? = 1 AND other.canonical_email = u.canonical_email)
      JOIN account_membership other_owner ON other_owner.user_id = other.id AND other_owner.role = 'owner'
      JOIN customer_account other_firm ON other_firm.id = other_owner.account_id
      JOIN licence_trial t ON t.account_id = other_firm.id
      WHERE owner.account_id = ? AND owner.role = 'owner' AND other_firm.account_type = 'organisation'
        AND other_firm.id != owner.account_id LIMIT 1`,
    args: [Number(matchInboxes()), accountId],
  })
  return rows.length > 0
}

export const firmTrialGuestLimit = 2

export async function workspaceTrialAccess(
  db: TrialReader,
  accountId: string,
  userId: string,
  now: number,
) {
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT a.account_type, m.role, t.expires_at, p.user_id AS participant,
      (SELECT COUNT(*) FROM licence_trial_participant guests
       JOIN account_membership gm ON gm.account_id = guests.account_id AND gm.user_id = guests.user_id
       WHERE guests.account_id = a.id AND gm.role IN ('admin','member')) AS guests
      FROM account_membership m JOIN customer_account a ON a.id = m.account_id
      LEFT JOIN licence_trial t ON t.account_id = a.id
      LEFT JOIN licence_trial_participant p ON p.account_id = a.id AND p.user_id = m.user_id
      WHERE a.id = ? AND m.user_id = ?`,
    args: [accountId, userId],
  })
  const expiresAt = row?.expires_at == null ? null : Number(row.expires_at)
  const firm = row?.account_type === 'organisation'
  const eligible =
    row?.role === 'owner' || (firm && (row?.role === 'admin' || row?.role === 'member'))
  const participant = eligible && expiresAt !== null && (firm ? row?.participant === userId : true)
  const active = expiresAt !== null && expiresAt > now
  const full =
    firm &&
    active &&
    eligible &&
    !participant &&
    row?.role !== 'owner' &&
    Number(row?.guests) >= firmTrialGuestLimit
  const canStart =
    eligible &&
    expiresAt === null &&
    licenceTrialsEnabled() &&
    !(firm
      ? await ownerHasAnotherFirmTrial(db, accountId)
      : await personalTrialAlreadyUsed(db, userId))
  return {
    expiresAt,
    participant,
    canStart,
    canJoin: eligible && active && !participant && !full,
    full,
    eligible,
  }
}

export async function listFirmTrialParticipants(db: TrialReader, accountId: string) {
  const { rows } = await db.execute({
    sql: `SELECT u.id, u.name, m.role
      FROM licence_trial_participant p
      JOIN account_membership m ON m.account_id = p.account_id AND m.user_id = p.user_id
      JOIN user u ON u.id = p.user_id WHERE p.account_id = ?
        AND m.role IN ('owner','admin','member') ORDER BY m.role != 'owner', p.joined_at, u.id`,
    args: [accountId],
  })
  return rows.map((row) => ({ id: String(row.id), name: String(row.name), role: String(row.role) }))
}

export async function listDesktopTrialWorkspaces(
  db: Client,
  userId: string,
  serverTime = Date.now(),
) {
  const { rows } = await db.execute({
    sql: 'SELECT account_id FROM account_membership WHERE user_id = ?',
    args: [userId],
  })
  const states = await Promise.all(
    rows.map(async ({ account_id }) => {
      const id = String(account_id)
      const { eligible: _eligible, ...state } = await workspaceTrialAccess(
        db,
        id,
        userId,
        serverTime,
      )
      return [id, state] as const
    }),
  )
  return { serverTime, workspaces: Object.fromEntries(states) }
}

export async function getFirmTrialSummary(db: Client, accountId: string, now = Date.now()) {
  const [trial, participants] = await Promise.all([
    getLicenceTrial(db, accountId, now),
    listFirmTrialParticipants(db, accountId),
  ])
  return {
    trial,
    participants,
    daysLeft:
      trial.expiresAt === null
        ? null
        : Math.max(0, Math.ceil((trial.expiresAt - now) / 86_400_000)),
  }
}
