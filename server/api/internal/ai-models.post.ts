import { client } from '../../../lib/db'
import { changeAiModel } from '../../utils/ai-model-registry'
import { applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { changeOcrRecoveryPolicy } from '../../utils/ocr-recovery-policy'
import { readSameOriginJson } from '../../utils/json-request'
import { changeCatalogVariant } from '../../utils/ai-catalog'

export default applicationRoute('/api/internal/ai-models', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const input = await readSameOriginJson(event)
  if (input.action === 'ocr_recovery_policy')
    return changeOcrRecoveryPolicy(client, actor.id, input)
  if (typeof input.action === 'string' && input.action.startsWith('catalog_'))
    return changeCatalogVariant(client, actor.id, input)
  return changeAiModel(client, actor.id, input)
})
