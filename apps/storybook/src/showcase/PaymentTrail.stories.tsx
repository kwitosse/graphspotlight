import { Example } from '../Example'
import { MoneyTrail } from './PaymentTrail'
import source from './PaymentTrail?raw'

export default { title: 'Analysis/Paths and routes', id: 'payment-trail' }

export const FollowPayments = {
  name: 'Follow payments in time order',
  render: () => (
    <Example
      title="Follow payments in time order"
      lead="Find only the paths where each payment comes after the one before it."
      hint="Choose “With a similar amount too” to see which path carries the money."
      source={source}
    >
      <MoneyTrail />
    </Example>
  )
}
