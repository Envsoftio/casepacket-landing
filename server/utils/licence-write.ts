import type { Client, Transaction } from '@libsql/client'
import { setTimeout } from 'node:timers/promises'

let localWrite = Promise.resolve()

async function runWrite<T>(db: Client, operation: (tx: Transaction) => Promise<T>) {
  for (const delay of [10, 25, 50, null]) {
    let tx: Transaction
    try {
      tx = await db.transaction('write')
    } catch (error) {
      if (delay === null || (error as { code?: string })?.code !== 'SQLITE_BUSY') throw error
      await setTimeout(delay)
      continue
    }
    try {
      return await operation(tx)
    } finally {
      tx.close()
    }
  }
  throw new Error('Could not start licence write.')
}

export async function runLicenceWrite<T>(db: Client, operation: (tx: Transaction) => Promise<T>) {
  if (db.protocol !== 'file') return runWrite(db, operation)
  // Concurrent local libSQL clients can leave an unfinished statement while
  // competing for the write lock. Queue local challenges and grants together.
  const result = localWrite.then(() => runWrite(db, operation))
  localWrite = result.then(
    () => {},
    () => {},
  )
  return result
}
