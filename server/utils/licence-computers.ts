import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto'
import type { Client, Transaction } from '@libsql/client'
import { runLicenceWrite } from './licence-write.ts'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'
import { applicationFailure } from './application-error.ts'

const hourMs = 60 * 60 * 1000
const platforms = new Set(['macos-arm64', 'macos-x64', 'windows-x64', 'linux-x64'])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function canonicalBytes(value: unknown, length: number) {
  if (typeof value !== 'string' || value.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(value))
    applicationFailure(422)
  const decoded = Buffer.from(value, 'base64url')
  if (decoded.length !== length || decoded.toString('base64url') !== value) applicationFailure(422)
  return decoded
}

export async function createComputerChallenge(
  db: Client,
  accountId: string,
  userId: string,
  input: Record<string, unknown>,
  now = Date.now(),
) {
  const { publicKey, platform } = input
  canonicalBytes(publicKey, 32)
  if (typeof platform !== 'string' || !platforms.has(platform)) applicationFailure(422)
  return runLicenceWrite(db, async (tx) => {
    const member = await tx.execute({
      sql: 'SELECT 1 FROM account_membership WHERE account_id=? AND user_id=?',
      args: [accountId, userId],
    })
    if (!member.rows.length) applicationFailure(403)
    await tx.execute({
      sql: 'DELETE FROM licence_computer_challenge WHERE expires_at<=?',
      args: [now],
    })
    const id = randomUUID()
    const nonce = randomBytes(32).toString('base64url')
    const expiresAt = now + 5 * 60 * 1000
    const inserted = await tx.execute({
      sql: `INSERT INTO licence_computer_challenge (id,account_id,user_id,nonce,public_key,platform,expires_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE
        (SELECT COUNT(*) FROM licence_computer_challenge WHERE user_id=?3)<30
        AND (SELECT COUNT(*) FROM licence_computer_challenge WHERE account_id=?2)<1200`,
      args: [id, accountId, userId, nonce, String(publicKey), platform, expiresAt],
    })
    if (!inserted.rowsAffected) applicationFailure(429)
    await tx.commit()
    return { challengeId: id, payload: `casepacket-computer-v1:${id}:${nonce}`, expiresAt }
  })
}

export async function verifyComputerChallenge(
  tx: Transaction,
  accountId: string,
  userId: string,
  input: unknown,
  now: number,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) applicationFailure(422)
  const { challengeId, signature } = input as Record<string, unknown>
  if (typeof challengeId !== 'string' || !uuid.test(challengeId)) applicationFailure(422)
  const signed = canonicalBytes(signature, 64)
  const {
    rows: [challenge],
  } = await tx.execute({
    sql: `SELECT nonce,public_key,platform FROM licence_computer_challenge
      WHERE id=? AND account_id=? AND user_id=? AND expires_at>? AND used_at IS NULL`,
    args: [challengeId, accountId, userId, now],
  })
  if (!challenge) applicationFailure(403)
  const publicKey = String(challenge.public_key)
  const key = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: publicKey } })
  const payload = Buffer.from(`casepacket-computer-v1:${challengeId}:${challenge.nonce}`)
  if (!verify(null, payload, key, signed)) applicationFailure(403)
  await tx.execute({
    sql: 'UPDATE licence_computer_challenge SET used_at=? WHERE id=?',
    args: [now, challengeId],
  })
  return {
    publicKey,
    platform: String(challenge.platform),
    thumbprint: createHash('sha256')
      .update(Buffer.from(publicKey, 'base64url'))
      .digest('base64url'),
  }
}

export async function registerComputer(
  tx: Transaction,
  accountId: string,
  userId: string,
  assignmentId: string | undefined,
  proof: Awaited<ReturnType<typeof verifyComputerChallenge>>,
  now: number,
  nextCheckAt: number,
  replaceOwnTrialComputer = false,
) {
  const kind = assignmentId ? 'licence' : 'trial'
  const limit = assignmentId ? 2 : 1
  const scopeId = assignmentId ? `seat:${assignmentId}` : `trial:${accountId}:${userId}`
  const {
    rows: [existing],
  } = await tx.execute({
    sql: 'SELECT id,user_id,removed_at,platform FROM licence_computer WHERE scope_id=? AND key_thumbprint=?',
    args: [scopeId, proof.thumbprint],
  })
  if (existing) {
    if (
      existing.removed_at !== null ||
      existing.user_id !== userId ||
      existing.platform !== proof.platform
    )
      return null
    await tx.execute({
      sql: 'UPDATE licence_computer SET last_verified_at=?,next_check_at=? WHERE id=?',
      args: [now, nextCheckAt, String(existing.id)],
    })
    return { added: false }
  }
  const {
    rows: [usage],
  } = await tx.execute({
    sql: `SELECT COUNT(CASE WHEN removed_at IS NULL THEN 1 END) AS active,
      COUNT(CASE WHEN removed_at IS NOT NULL THEN 1 END) AS removed,
      COUNT(CASE WHEN is_replacement=1 THEN 1 END) AS replacements
      FROM licence_computer WHERE scope_id=?`,
    args: [scopeId],
  })
  let retiring: string[] = []
  if (Number(usage?.active) >= limit) {
    // A trial participant who signs in again after reinstalling or resetting the app has a new
    // computer key. Move their trial to this computer instead of refusing it, within the
    // same replacement budget as a manual removal.
    if (kind !== 'trial' || !replaceOwnTrialComputer) return null
    const { rows: active } = await tx.execute({
      sql: 'SELECT id,user_id FROM licence_computer WHERE scope_id=? AND removed_at IS NULL',
      args: [scopeId],
    })
    if (active.some((row) => row.user_id !== userId)) return null
    retiring = active.map((row) => String(row.id))
  }
  const replacement = retiring.length > 0 || Number(usage?.removed) > Number(usage?.replacements)
  if (replacement) {
    const budget = Number(casePacketEnv('LICENCE_REPLACEMENTS_PER_30_DAYS') ?? 3)
    if (!Number.isInteger(budget) || budget < 0 || budget > 100) applicationFailure(503)
    const {
      rows: [recent],
    } = await tx.execute({
      sql: `SELECT COUNT(*) AS n FROM licence_computer WHERE account_id=? AND grant_kind=?
        AND user_id=? AND is_replacement=1 AND registered_at>=?`,
      args: [accountId, kind, userId, now - 30 * 24 * hourMs],
    })
    if (Number(recent?.n) >= budget) {
      const approval = await tx.execute({
        sql: `UPDATE licence_computer_replacement_approval SET used_at=?1 WHERE id=(
          SELECT id FROM licence_computer_replacement_approval WHERE account_id=?2 AND user_id=?3
            AND expires_at>?1 AND used_at IS NULL ORDER BY expires_at LIMIT 1)`,
        args: [now, accountId, userId],
      })
      if (!approval.rowsAffected) return null
    }
  }
  for (const retired of retiring) {
    const reason = 'Replaced when the trial was opened on another computer'
    await tx.execute({
      sql: 'UPDATE licence_computer SET removed_at=?,removal_reason=?,generation=generation+1 WHERE id=?',
      args: [now, reason, retired],
    })
    await auditComputer(tx, accountId, userId, 'licence_computer.removed', retired, { reason }, now)
  }
  const id = randomUUID()
  const platformName = proof.platform.startsWith('macos-')
    ? 'Mac'
    : proof.platform.startsWith('windows-')
      ? 'Windows'
      : 'Linux'
  const label = `${platformName} ${id.slice(0, 6)}`
  await tx.execute({
    sql: `INSERT INTO licence_computer
      (id,scope_id,account_id,user_id,assignment_id,grant_kind,public_key,algorithm,key_thumbprint,platform,label,registered_at,last_verified_at,next_check_at,is_replacement)
      VALUES (?,?,?,?,?,?,?,'EdDSA',?,?,?,?,?,?,?)`,
    args: [
      id,
      scopeId,
      accountId,
      userId,
      assignmentId ?? null,
      kind,
      proof.publicKey,
      proof.thumbprint,
      proof.platform,
      label,
      now,
      now,
      nextCheckAt,
      Number(replacement),
    ],
  })
  await auditComputer(tx, accountId, userId, 'licence_computer.added', id, {}, now)
  return { added: true }
}

async function auditComputer(
  tx: Transaction,
  accountId: string,
  actorId: string,
  event: string,
  subject: string,
  detail: object,
  now: number,
) {
  await tx.execute({
    sql: `INSERT INTO audit_event (id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
      VALUES (?,?,?,?,'licence_computer',?,?,?)`,
    args: [randomUUID(), accountId, actorId, event, subject, JSON.stringify(detail), now],
  })
}

export async function listComputers(
  db: Client,
  accountId: string,
  userId: string,
  canManage: boolean,
) {
  const { rows } = await db.execute({
    sql: `SELECT c.id,c.user_id,c.label,c.platform,c.registered_at,c.last_verified_at,c.next_check_at,u.name
      FROM licence_computer c JOIN user u ON u.id=c.user_id
      WHERE c.account_id=? AND c.removed_at IS NULL AND (c.user_id=? OR ?)
      ORDER BY c.registered_at DESC`,
    args: [accountId, userId, Number(canManage)],
  })
  return rows.map((row) => ({
    id: String(row.id),
    holderId: String(row.user_id),
    holder: String(row.name),
    label: String(row.label),
    platform: String(row.platform),
    registeredAt: Number(row.registered_at),
    lastVerifiedAt: Number(row.last_verified_at),
    nextCheckAt: Number(row.next_check_at),
  }))
}

export async function removeComputer(
  db: Client,
  accountId: string,
  actorId: string,
  computerId: string,
  context: { staff?: boolean; recentlySignedIn?: boolean; reason?: unknown },
  now = Date.now(),
) {
  if (!uuid.test(computerId)) applicationFailure(404)
  const tx = await db.transaction('write')
  try {
    const {
      rows: [computer],
    } = await tx.execute({
      sql: 'SELECT user_id,assignment_id FROM licence_computer WHERE id=? AND account_id=? AND removed_at IS NULL',
      args: [computerId, accountId],
    })
    if (!computer) applicationFailure(404)
    let reason = 'Removed by holder'
    if (!context.staff && computer.user_id === actorId) {
      if (!context.recentlySignedIn) applicationFailure(403)
      const member = await tx.execute({
        sql: 'SELECT 1 FROM account_membership WHERE account_id=? AND user_id=?',
        args: [accountId, actorId],
      })
      if (!member.rows.length) applicationFailure(403)
    } else {
      if (!context.staff) {
        const permission = await tx.execute({
          sql: `SELECT 1 FROM account_membership m JOIN customer_account a ON a.id=m.account_id WHERE m.account_id=? AND m.user_id=?
            AND a.account_type='organisation' AND m.role IN ('owner','admin')`,
          args: [accountId, actorId],
        })
        if (!permission.rows.length) applicationFailure(403)
      }
      if (
        typeof context.reason !== 'string' ||
        context.reason.trim().length < 3 ||
        context.reason.length > 500
      )
        applicationFailure(422)
      reason = context.reason.trim()
    }
    await tx.execute({
      sql: 'UPDATE licence_computer SET removed_at=?,removal_reason=?,generation=generation+1 WHERE id=?',
      args: [now, reason, computerId],
    })
    if (computer.assignment_id)
      await tx.execute({
        sql: 'UPDATE licence_seat_assignment SET generation=generation+1 WHERE id=? AND ended_at IS NULL',
        args: [String(computer.assignment_id)],
      })
    await auditComputer(
      tx,
      accountId,
      actorId,
      'licence_computer.removed',
      computerId,
      { reason },
      now,
    )
    await tx.commit()
    return { removed: true }
  } finally {
    tx.close()
  }
}

export async function approveComputerReplacement(
  db: Client,
  accountId: string,
  actorId: string,
  userId: unknown,
  reason: unknown,
  now = Date.now(),
) {
  if (
    typeof userId !== 'string' ||
    !userId ||
    userId.length > 128 ||
    typeof reason !== 'string' ||
    reason.trim().length < 3 ||
    reason.length > 500
  )
    applicationFailure(422)
  const tx = await db.transaction('write')
  try {
    const id = randomUUID()
    const result = await tx.execute({
      sql: `INSERT INTO licence_computer_replacement_approval (id,account_id,user_id,approved_by_user_id,reason,expires_at)
        SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS (SELECT 1 FROM account_membership WHERE account_id=?2 AND user_id=?3)`,
      args: [id, accountId, userId, actorId, reason.trim(), now + 24 * hourMs],
    })
    if (!result.rowsAffected) applicationFailure(404)
    await auditComputer(
      tx,
      accountId,
      actorId,
      'licence_computer.replacement_approved',
      id,
      { userId, reason: reason.trim() },
      now,
    )
    await tx.commit()
    return { approved: true }
  } finally {
    tx.close()
  }
}
