import { getHeader, getRequestWebStream, type H3Event } from 'h3'
import { applicationFailure } from './application-error.ts'
import { requireSamePortalOrigin } from './portal-request-origin.ts'

export async function readJsonBytes(event: H3Event, limit: number) {
  const length = Number(getHeader(event, 'content-length') || 0)
  if (Number.isFinite(length) && length > limit) applicationFailure(422)
  if (
    (getHeader(event, 'content-type') || '').split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    applicationFailure(400)

  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) return Buffer.alloc(0)

  const chunks: Buffer[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks, size)
      const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
      size += bytes.length
      if (size > limit) {
        void reader.cancel().catch(() => {})
        applicationFailure(422)
      }
      chunks.push(bytes)
    }
  } finally {
    reader.releaseLock()
  }
}

export async function readSameOriginJson(event: H3Event): Promise<Record<string, unknown>> {
  requireSamePortalOrigin(event)
  const bytes = await readJsonBytes(event, 49152)
  try {
    const input: unknown = JSON.parse(bytes.toString('utf8'))
    if (input && typeof input === 'object' && !Array.isArray(input))
      return input as Record<string, unknown>
  } catch {
    /* Invalid JSON uses the shared request error. */
  }
  applicationFailure(400)
}
