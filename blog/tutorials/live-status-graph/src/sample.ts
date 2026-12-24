import type { Call, Change, State } from './feed'

const calls: Call[] = [
  ['Web', 'Gateway'],
  ['Mobile', 'Gateway'],
  ['Gateway', 'Auth'],
  ['Gateway', 'Orders'],
  ['Gateway', 'Catalog'],
  ['Orders', 'Payments'],
  ['Orders', 'Inventory'],
  ['Catalog', 'Search']
]
const since = new Date().toISOString()
const ids = [...new Set(calls.flat())]
export const sample: State = {
  services: ids.map((id) => ({ id, status: 'ok', since })),
  calls
}

const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)]!

/** Mostly a new status. Now and then the Tags service comes or goes. */
export function randomChange({ services }: State): Change {
  const since = new Date().toISOString()
  if (Math.random() < 0.15)
    return services.some(({ id }) => id === 'Tags')
      ? { remove: 'Tags' }
      : {
          set: { id: 'Tags', status: 'ok', since },
          calls: [['Catalog', 'Tags']]
        }
  const troubled = services.filter(({ status }) => status !== 'ok')
  const { id, status } = pick(troubled.length > 2 ? troubled : services)
  const next = status === 'ok' ? pick(['slow' as const, 'down' as const]) : 'ok'
  return { set: { id, status: next, since } }
}
