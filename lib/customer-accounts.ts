import { randomUUID } from 'node:crypto'
import { client } from './db.ts'

export async function ensureInitialAccount(
  user: { id: string; name: string; email: string },
  database = client,
) {
  const now = Date.now()
  const accountId = randomUUID()
  await database.batch(
    [
      {
        sql: `INSERT INTO customer_account (id, account_type, name, personal_owner_user_id, created_at)
          SELECT ?, 'organisation', signup_organisation_name, NULL, ?
          FROM user WHERE id = ? AND signup_account_id IS NULL
            AND signup_account_type = 'organisation'
            AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?)`,
        args: [accountId, now, user.id, user.id],
      },
      {
        sql: `INSERT INTO customer_account (id, account_type, name, personal_owner_user_id, created_at)
          SELECT ?, 'personal', ?, ?, ?
          FROM user WHERE id = ? AND signup_account_id IS NULL
            AND signup_account_type IS NOT 'organisation'
            AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?)
            AND NOT EXISTS (SELECT 1 FROM account_membership WHERE user_id = ?)
            AND (signup_account_type = 'personal' OR NOT EXISTS (
              SELECT 1 FROM organisation_invitation
              WHERE invitee_email = ? AND invitation_type = 'member'
                AND invitation_status = 'pending' AND expires_at > ?
            ))
          ON CONFLICT(personal_owner_user_id) DO NOTHING`,
        args: [
          accountId,
          `${user.name || 'My'} personal account`,
          user.id,
          now,
          user.id,
          user.id,
          user.id,
          user.email.toLowerCase(),
          now,
        ],
      },
      {
        sql: `INSERT INTO account_membership (account_id, user_id, role, created_at)
          SELECT id, ?, 'owner', ? FROM customer_account
          WHERE (id = ? OR personal_owner_user_id = ?)
            AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?)
            AND EXISTS (SELECT 1 FROM user WHERE id = ? AND signup_account_id IS NULL)
          ON CONFLICT(account_id, user_id) DO NOTHING`,
        args: [user.id, now, accountId, user.id, user.id, user.id],
      },
      {
        sql: `INSERT INTO audit_event
          (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
          SELECT ?, id, ?, 'organisation.created', 'account', id, 'Created organisation at sign-up', ?
          FROM customer_account WHERE id = ? AND account_type = 'organisation'`,
        args: [randomUUID(), user.id, now, accountId],
      },
      {
        sql: `UPDATE user SET signup_account_id = (
            SELECT id FROM customer_account WHERE id = ? OR personal_owner_user_id = ?
            ORDER BY id = ? DESC LIMIT 1
          )
          WHERE id = ? AND signup_account_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = ?)`,
        args: [accountId, user.id, accountId, user.id, user.id],
      },
    ],
    'write',
  )
}

export async function listCustomerAccounts(userId: string) {
  const { rows } = await client.execute({
    sql: `SELECT a.id, a.name, a.account_type, m.role
      FROM account_membership m JOIN customer_account a ON a.id = m.account_id
      WHERE m.user_id = ? ORDER BY CASE a.account_type WHEN 'personal' THEN 0 ELSE 1 END, a.name, a.id`,
    args: [userId],
  })
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    accountType: String(row.account_type) as 'personal' | 'organisation',
    role: String(row.role),
  }))
}

export async function canUseOrganisationAsPersonal(
  database: Pick<typeof client, 'execute'>,
  accountId: string,
  userId: string,
) {
  const result = await database.execute({
    sql: `SELECT 1 FROM customer_account a
      JOIN account_membership m ON m.account_id = a.id
      WHERE a.id = ? AND a.account_type = 'organisation' AND m.user_id = ? AND m.role = 'owner'
        AND NOT EXISTS (SELECT 1 FROM account_membership WHERE account_id = a.id AND user_id != m.user_id)
        AND NOT EXISTS (SELECT 1 FROM organisation_invitation WHERE account_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM licence_trial WHERE account_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM licence_purchase WHERE account_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM licence_term WHERE account_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM customer_account WHERE personal_owner_user_id = m.user_id)`,
    args: [accountId, userId],
  })
  return result.rows.length > 0
}
