import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@libsql/client'

export function fileDatabase(t, prefix) {
  const testRunDirectory = process.env.CASEPACKET_TEST_DB_DIR
  const directory = mkdtempSync(join(testRunDirectory || tmpdir(), prefix))
  const url = `file:${join(directory, 'portal.db')}`
  const clients = []
  t.after(() => {
    for (const client of clients) client.close()
    if (!testRunDirectory) rmSync(directory, { recursive: true, force: true })
  })
  return {
    directory,
    url,
    open() {
      const client = createClient({ url })
      clients.push(client)
      return client
    },
  }
}
