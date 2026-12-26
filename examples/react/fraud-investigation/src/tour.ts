import type { Case } from './case'
import { formatDuration, formatMoney } from './format'
import type { CaseState } from './app'

export interface TourStep {
  title: string
  text: string
  /** What the step changes. Everything else starts fresh. */
  state: Partial<CaseState>
  /** Plays the payments from the first day on. */
  play?: boolean
}

/** Walks through the sample case. All numbers come from the data. */
export function createTour(data: Case): TourStep[] {
  const [first, , club] = data.alerts.map(({ account }) => account)
  const alert = first!
  const trace = data.trace(alert, 'out')
  const [end] = trace.ends
  const facts = data.factsOf(alert)
  const [group] = data.groups()
  const around = (...ids: string[]) =>
    new Set(ids.flatMap((id) => [id, ...data.neighbors(id)]))
  const device = data
    .neighbors(alert)
    .find((id) => data.entities.get(id)!.kind === 'device')!
  const partner = data
    .neighbors(device)
    .find((id) => id !== alert && data.factsOf(id).received > 0)!
  const clubFacts = data.factsOf(club!)
  return [
    {
      title: 'An alert comes in',
      text: `${data.name(alert)} is a few days old. It received ${formatMoney(facts.received)} and passed on ${Math.round(facts.passedOn * 100)} % of it.`,
      state: {
        opened: around(alert),
        selection: { type: 'node', id: alert }
      }
    },
    {
      title: 'Follow the money',
      text: `It is split, moved through new accounts and leaves the bank. ${formatMoney(end!.amount)} reach the ${data.name(end!.id).toLowerCase()}, all within ${formatDuration(trace.end - trace.start)}.`,
      state: { opened: new Set([...trace.nodes]), trace, view: 'flow' }
    },
    {
      title: 'Look at what they share',
      text: `Five accounts sign in from ${data.name(device)}. One of them, ${data.name(partner)}, collects money too, and no alert had named it.`,
      state: {
        opened: new Set([...around(alert, device), ...data.neighbors(partner)]),
        selection: { type: 'node', id: device }
      }
    },
    {
      title: 'Watch it happen',
      text: 'The accounts are opened first, on two devices. A few days later the money rushes through all of them.',
      state: { opened: new Set(group!.nodes.flatMap((id) => [...around(id)])) },
      play: true
    },
    {
      title: 'Find the groups',
      text: `Sorted by who shares devices and pays whom, the whole case has two groups with warning signs. The first holds all ${group!.accounts.length} accounts of this ring.`,
      state: {
        opened: new Set(data.entities.keys()),
        view: 'groups',
        group: group!.id
      }
    },
    {
      title: 'Rule out a false alarm',
      text: `${data.name(club!)} raised an alert as well. It is nine years old, shares no device and kept most of its ${formatMoney(clubFacts.received)}. It looks like a club that collects its yearly fee.`,
      state: {
        opened: around(club!),
        selection: { type: 'node', id: club! }
      }
    }
  ]
}
