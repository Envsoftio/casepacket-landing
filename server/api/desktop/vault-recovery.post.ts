import { auth } from '../../../lib/auth'
import { client } from '../../../lib/db'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { readJsonBytes } from '../../utils/json-request'
import {
  admitVaultRecoveryAttempt,
  checkDepartedMemberBackup,
  checkVaultRestore,
  hasRecentVaultSignIn,
  recoverDepartedMemberVaultKey,
  recoverVaultKey,
  saveVaultRecoveryKey,
  workspaceRecoveryIdentity,
} from '../../utils/vault-recovery'

export default applicationRoute('/api/desktop/vault-recovery', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const authorization = getHeader(event, 'authorization')
  if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) applicationFailure(401)
  const profile = await auth.api.oauth2UserInfo({ headers: new Headers({ authorization }) })
  if (
    !('casepacket_accounts' in profile) ||
    !Array.isArray(profile.casepacket_accounts) ||
    typeof profile.sub !== 'string'
  )
    applicationFailure(403)

  const bytes = await readJsonBytes(event, 4096)
  let body: unknown
  try {
    body = JSON.parse(bytes.toString('utf8'))
  } catch {
    applicationFailure(400)
  } finally {
    bytes.fill(0)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) applicationFailure(400)
  const { action, accountId, vaultId, recoveryKey, password, memberUserId } = body as Record<
    string,
    unknown
  >
  if (
    typeof accountId !== 'string' ||
    !accountId ||
    accountId.length > 128 ||
    typeof vaultId !== 'string' ||
    !/^[0-9a-f]{64}$/.test(vaultId)
  )
    applicationFailure(422)
  if (!profile.casepacket_accounts.some((account) => account?.id === accountId))
    applicationFailure(403)
  const creator = { accountId, userId: profile.sub, vaultId }
  const committing = action === 'check_workspace_commit'
  const workspace =
    committing ||
    action === 'save_workspace' ||
    action === 'recover_workspace' ||
    action === 'check_workspace'
  if (workspace && (memberUserId !== undefined || password !== undefined)) applicationFailure(422)
  const identity = workspace ? workspaceRecoveryIdentity(creator) : creator
  // A confirmed restore may take longer than the fresh sign-in window.
  // This live membership check never grants a key or authorizes preview.
  if (committing) {
    if (recoveryKey !== undefined) applicationFailure(422)
    if ((body as Record<string, unknown>).creatorUserId !== profile.sub) applicationFailure(403)
    return checkVaultRestore(client, identity)
  }

  if (
    (action === 'save' || action === 'save_workspace') &&
    typeof recoveryKey === 'string' &&
    /^[0-9a-f]{64}$/i.test(recoveryKey)
  ) {
    await saveVaultRecoveryKey(client, identity, recoveryKey)
    return { saved: true }
  }
  if (action === 'check_departed' || action === 'recover_departed') {
    if (typeof memberUserId !== 'string' || !memberUserId || memberUserId.length > 128)
      applicationFailure(422)
    const departed = { ...identity, userId: memberUserId }
    if (action === 'check_departed') {
      await checkDepartedMemberBackup(client, departed, profile.sub)
      return { allowed: true }
    }
    // Check the current role and membership again in the same transaction as release.
    if (!(await verifyRecoveryPassword(profile.sub, password))) {
      setResponseStatus(event, 403)
      return { passwordIncorrect: true }
    }
    return { recoveryKey: await recoverDepartedMemberVaultKey(client, departed, profile.sub) }
  }
  const checking = action === 'check_restore' || action === 'check_workspace'
  if (action === 'recover' || action === 'recover_workspace' || checking) {
    if (checking && password !== undefined) applicationFailure(422)
    if (password === undefined) {
      if (
        !hasRecentVaultSignIn(
          'casepacket_authenticated_at' in profile
            ? profile.casepacket_authenticated_at
            : undefined,
        )
      ) {
        setResponseStatus(event, 428)
        return { signInRequired: true }
      }
      if (checking) return checkVaultRestore(client, identity)
      await admitVaultRecoveryAttempt(client, profile.sub)
    } else {
      if (!(await verifyRecoveryPassword(profile.sub, password))) applicationFailure(403)
    }
    return { recoveryKey: await recoverVaultKey(client, identity) }
  }
  applicationFailure(422)
})

async function verifyRecoveryPassword(userId: string, password: unknown) {
  if (typeof password !== 'string' || !password || password.length > 128) applicationFailure(422)
  await admitVaultRecoveryAttempt(client, userId)
  const context = await auth.$context
  const credential = (await context.internalAdapter.findAccounts(userId)).find(
    (account) => account.providerId === 'credential',
  )
  return Boolean(
    credential?.password &&
    (await context.password.verify({ hash: credential.password, password })),
  )
}
