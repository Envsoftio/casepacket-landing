import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const directory = await mkdtemp(join(tmpdir(), 'casepacket-tests-'))
try {
  const args = process.argv.slice(2)
  const tests = spawn(
    process.execPath,
    ['--test', ...(args.length ? args : ['tests/*.test.mjs'])],
    {
      env: {
        ...process.env,
        CASEPACKET_TEST_DB_DIR: directory,
        TURSO_DATABASE_URL: 'file::memory:',
        TURSO_AUTH_TOKEN: '',
      },
      stdio: 'inherit',
    },
  )
  const [code] = await once(tests, 'close')
  process.exitCode = code ?? 1
} finally {
  // libSQL can retain native file handles after client.close(). Once the test
  // process and its isolated workers exit, Windows can remove the databases.
  await rm(directory, { recursive: true, force: true, maxRetries: 3 })
}
