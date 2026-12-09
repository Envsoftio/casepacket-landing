import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import {
  changeOcrRecoveryPolicy,
  readOcrRecoveryPolicy,
} from '../server/utils/ocr-recovery-policy.ts'

test('OCR download pause and execution authorization are independent and audited', async () => {
  const db = createClient({ url: ':memory:' })
  try {
    await migrate(drizzle(db), {
      migrationsFolder: fileURLToPath(new URL('../drizzle/', import.meta.url)),
    })
    await db.execute(
      "INSERT INTO user (id, email, name) VALUES ('synthetic-staff', 'staff@example.test', 'Staff')",
    )
    const catalog = () => db.execute('SELECT sequence, issued_at FROM ai_catalog_head')
    const originalCatalog = (await catalog()).rows
    const change = (control, enabled) =>
      changeOcrRecoveryPolicy(db, 'synthetic-staff', {
        action: 'ocr_recovery_policy',
        control,
        enabled,
      })
    assert.deepEqual(await readOcrRecoveryPolicy(db), {
      version: 1,
      download_enabled: false,
      execution_enabled: false,
    })
    await change('download', true)
    await change('execution', true)
    assert.deepEqual(await change('download', false), {
      version: 1,
      download_enabled: false,
      execution_enabled: true,
    })
    await change('download', false)
    assert.deepEqual(await change('execution', false), {
      version: 1,
      download_enabled: false,
      execution_enabled: false,
    })
    await assert.rejects(() => change('model', true))
    assert.deepEqual((await catalog()).rows, originalCatalog)
    assert.deepEqual(
      (
        await db.execute(
          "SELECT event_type, subject_id FROM audit_event WHERE event_type GLOB 'ocr_recovery.*' ORDER BY rowid",
        )
      ).rows.map((row) => [row.event_type, row.subject_id]),
      [
        ['ocr_recovery.download', 'ocr:paddleocr-vl-1.6'],
        ['ocr_recovery.execution', 'ocr:paddleocr-vl-1.6'],
        ['ocr_recovery.download', 'ocr:paddleocr-vl-1.6'],
        ['ocr_recovery.execution', 'ocr:paddleocr-vl-1.6'],
      ],
    )
  } finally {
    db.close()
  }
})
