import { createPrivateKey, randomUUID, sign } from 'node:crypto'
import type { Client } from '@libsql/client'
import { applicationFailure } from './application-error.ts'
import { licenceTrialsEnabled, personalTrialAlreadyUsed, trialDuration } from './licence-trials.ts'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'

export function signingKey() {
  const keyId = casePacketEnv('DESKTOP_LICENCE_SIGNING_KEY_ID')
  const pem = casePacketEnv('DESKTOP_LICENCE_SIGNING_KEY')
  if (!keyId || !/^[A-Za-z0-9_-]{1,64}$/.test(keyId) || !pem) applicationFailure(503)
  try {
    const privateKey = createPrivateKey(pem)
    if (privateKey.asymmetricKeyType === 'ed25519') return { keyId, privateKey }
  } catch {
    // Report configuration failures without exposing key material.
  }
  applicationFailure(503)
}

export function signDesktopGrant(key: ReturnType<typeof signingKey>, typ: string, payload: object) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'EdDSA', typ, kid: key.keyId })
  const input = `${header}.${encode(payload)}`
  return `${input}.${sign(null, Buffer.from(input), key.privateKey).toString('base64url')}`
}

export async function activateDesktopTrial(db: Client, accountId: string, userId: string) {
  const key = signingKey()
  const tx = await db.transaction('write')
  try {
    const now = Date.now()
    const owner = await tx.execute({
      sql: `SELECT a.account_type FROM account_membership m JOIN customer_account a ON a.id = m.account_id
        WHERE m.account_id = ? AND m.user_id = ? AND m.role = 'owner'`,
      args: [accountId, userId],
    })
    if (owner.rows[0]?.account_type !== 'personal') applicationFailure(403)
    const trial = (
      await tx.execute({
        sql: 'SELECT expires_at FROM licence_trial WHERE account_id = ?',
        args: [accountId],
      })
    ).rows[0]
    const expiresAt = trial ? Number(trial.expires_at) : now + trialDuration
    if (expiresAt <= now) {
      await tx.commit()
      return { status: 'trial_ended' as const, expiresAt, serverTime: now }
    }
    if (!trial) {
      if (await personalTrialAlreadyUsed(tx, userId)) {
        await tx.commit()
        return { status: 'trial_ended' as const, expiresAt: now, serverTime: now }
      }
      if (!licenceTrialsEnabled()) applicationFailure(503)
      await tx.execute({
        sql: 'INSERT INTO licence_trial (account_id, started_by_user_id, started_at, expires_at) VALUES (?, ?, ?, ?)',
        args: [accountId, userId, now, expiresAt],
      })
      await tx.execute({
        sql: `INSERT INTO audit_event (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
          VALUES (?, ?, ?, 'licence_trial.start', 'licence_trial', ?, ?, ?)`,
        args: [randomUUID(), accountId, userId, accountId, JSON.stringify({ expiresAt }), now],
      })
    }
    const grant = signDesktopGrant(key, 'casepacket-trial+jwt', {
      iss: 'casepacket-licensing',
      aud: 'casepacket-desktop',
      sub: userId,
      accountId,
      iat: Math.floor(now / 1000),
      exp: Math.ceil(expiresAt / 1000),
      expiresAt,
      version: 3,
    })
    await tx.commit()
    return { status: 'active' as const, grant, expiresAt, serverTime: now }
  } catch (error) {
    await tx.rollback()
    throw error
  }
}
