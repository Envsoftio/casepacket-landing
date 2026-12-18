import { fromWebHandler } from 'h3'
import earlyAccess from '~~/lib/early-access-sheets.mjs'
import previewEarlyAccess from '~~/lib/preview-early-access.mjs'

export default fromWebHandler(import.meta.dev ? previewEarlyAccess : earlyAccess)
