import { client } from '../../../../lib/db'
import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { currentLicenceTerm, readLicenceSeats } from '../../../utils/licence-terms'

export default applicationRoute('/api/accounts/[accountId]/licence-seats', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  const canManage =
    account.accountType === 'organisation' && (account.role === 'owner' || account.role === 'admin')
  const [term, seats] = await Promise.all([
    currentLicenceTerm(client, account.id),
    readLicenceSeats(client, account.id, user.id, canManage),
  ])
  return {
    canManage,
    seatQuantity: term?.seatQuantity ?? 0,
    seats: seats.map(({ position, ...seat }) => {
      const personal = account.accountType === 'personal' && seat.role === 'owner'
      return {
        ...seat,
        assigned: personal ? !!term : position !== null,
        active: !!term && (personal || (position !== null && position <= term.seatQuantity)),
      }
    }),
  }
})
