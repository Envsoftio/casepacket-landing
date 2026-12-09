import { randomUUID } from 'node:crypto'
import type { Client } from '@libsql/client'
import { applicationFailure } from './application-error.ts'

const modelId = 'ocr:paddleocr-vl-1.6'

export async function readOcrRecoveryPolicy(db: Client) {
  const { rows } = await db.execute({
    sql: 'SELECT downloads_enabled, execution_enabled FROM ai_model WHERE id = ?',
    args: [modelId],
  })
  return {
    version: 1,
    download_enabled: rows[0]?.downloads_enabled === 1,
    execution_enabled: rows[0]?.execution_enabled === 1,
  }
}

export async function changeOcrRecoveryPolicy(db: Client, actor: string, input: unknown) {
  if (
    !input ||
    typeof input !== 'object' ||
    !('action' in input) ||
    input.action !== 'ocr_recovery_policy' ||
    !('control' in input) ||
    (input.control !== 'download' && input.control !== 'execution') ||
    !('enabled' in input) ||
    typeof input.enabled !== 'boolean'
  ) {
    applicationFailure(422)
  }
  const prefix = input.control === 'download' ? 'downloads' : 'execution'
  const column = `${prefix}_enabled`
  const enabled = Number(input.enabled)
  const now = Date.now()
  await db.batch(
    [
      {
        sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
        SELECT ?, ?, ?, 'ai_model', id, ?, ?
        FROM ai_model WHERE id = ? AND coalesce(${column}, 0) <> ?`,
        args: [
          randomUUID(),
          actor,
          `ocr_recovery.${input.control}`,
          JSON.stringify({ enabled: input.enabled }),
          now,
          modelId,
          enabled,
        ],
      },
      {
        sql: `UPDATE ai_model SET ${column} = ?, ${prefix}_updated_at = ?, ${prefix}_updated_by_user_id = ?
        WHERE id = ? AND coalesce(${column}, 0) <> ?`,
        args: [enabled, now, actor, modelId, enabled],
      },
    ],
    'write',
  )
  return readOcrRecoveryPolicy(db)
}
