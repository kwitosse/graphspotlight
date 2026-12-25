import { optimizeModularity } from '@graphspotlight/analytics'
import {
  createGraphStore,
  type RawEdge,
  type RawNode
} from '@graphspotlight/core'
import { formatMoney } from './format'

export type Kind =
  'account' | 'business' | 'payout' | 'device' | 'phone' | 'address'

export interface Entity {
  id: string
  kind: Kind
  label: string
  /** Accounts only: when the account was opened. */
  opened?: number
}

export interface Payment {
  time: number
  amount: number
}

/** All payments from one account to another, or the use of a device. */
export type Link = { id: string; source: string; target: string } & (
  | { type: 'payment'; payments: readonly Payment[] }
  | { type: 'uses'; since: number }
)

export interface Alert {
  account: string
  title: string
  text: string
}

export interface CaseData {
  entities: readonly Entity[]
  links: readonly Link[]
  alerts: readonly Alert[]
}

const HOUR = 3_600_000
/** Money that leaves within this time counts as passed on. */
export const PASS_ON_TIME = 48 * HOUR
const NEW_ACCOUNT = 30 * 24 * HOUR

export type Sign = 'passes on' | 'shared device' | 'new account' | 'round trip'

export interface Facts {
  received: number
  sent: number
  /** Share of the received money that left within 48 hours, 0 to 1. */
  passedOn: number
  /** The most other accounts on one of its devices. */
  sharedWith: number
  signs: readonly Sign[]
}

export interface Trace {
  from: string
  direction: 'out' | 'in'
  /** Accounts in the order the money reached them, starting with `from`. */
  nodes: readonly string[]
  links: readonly string[]
  /** What moved along each link as part of this trace. */
  amounts: ReadonlyMap<string, number>
  /** Where the trace ends, with the largest sum first. */
  ends: readonly { id: string; amount: number }[]
  start: number
  end: number
}

export interface Group {
  id: string
  name: string
  nodes: readonly string[]
  accounts: readonly string[]
  /** Accounts with at least two warning signs. */
  flagged: number
  /** Money that customers outside the group paid in. */
  paidIn: number
}

const sum = (payments: readonly Payment[]) =>
  payments.reduce((total, { amount }) => total + amount, 0)

/** Takes up to `amount` from the parts that came in within 48 hours. */
function take(parts: Payment[] | undefined, time: number, amount: number) {
  let taken = 0
  for (const part of parts ?? []) {
    if (Math.abs(time - part.time) > PASS_ON_TIME) continue
    const used = Math.min(part.amount, amount - taken)
    part.amount -= used
    taken += used
  }
  return taken
}

/** The case with everything the views look up again and again. */
export class Case {
  readonly entities: ReadonlyMap<string, Entity>
  readonly links: ReadonlyMap<string, Link>
  readonly alerts: readonly Alert[]
  private readonly linksOf = new Map<string, Link[]>()
  private readonly facts = new Map<string, Facts>()
  private found: readonly Group[] | undefined

  constructor(data: CaseData) {
    this.entities = new Map(data.entities.map((entity) => [entity.id, entity]))
    this.links = new Map(data.links.map((link) => [link.id, link]))
    this.alerts = data.alerts
    for (const link of data.links)
      for (const id of [link.source, link.target])
        this.linksOf.set(id, [...(this.linksOf.get(id) ?? []), link])
  }

  name(id: string): string {
    return this.entities.get(id)?.label ?? id
  }

  linksAt(id: string): readonly Link[] {
    return this.linksOf.get(id) ?? []
  }

  neighbors(id: string): string[] {
    const found = this.linksAt(id).map(({ source, target }) =>
      source === id ? target : source
    )
    return [...new Set(found)]
  }

  /** Single payments that leave or reach an account. */
  payments(id: string, direction: 'out' | 'in') {
    return this.linksAt(id).flatMap((link) =>
      link.type === 'payment' &&
      (direction === 'out' ? link.source : link.target) === id
        ? link.payments.map((payment) => ({ link, payment }))
        : []
    )
  }

  /** Simple rules that anyone can check, not a score. */
  factsOf(id: string): Facts {
    const known = this.facts.get(id)
    if (known) return known
    const incoming = this.payments(id, 'in').map(({ payment }) => payment)
    const outgoing = this.payments(id, 'out').map(({ payment }) => payment)
    const received = sum(incoming)
    const quick = outgoing.filter(({ time }) =>
      incoming.some(
        (payment) => time >= payment.time && time <= payment.time + PASS_ON_TIME
      )
    )
    const passedOn = received ? Math.min(1, sum(quick) / received) : 0
    const sharedWith = Math.max(
      0,
      ...this.neighbors(id)
        .filter((other) => this.entities.get(other)?.kind === 'device')
        .map((device) => this.neighbors(device).length - 1)
    )
    const opened = this.entities.get(id)?.opened
    const first = Math.min(...incoming.map(({ time }) => time))
    const signs: Sign[] = []
    if (this.entities.get(id)?.kind === 'account') {
      if (received >= 1000 && passedOn >= 0.8) signs.push('passes on')
      if (sharedWith >= 2) signs.push('shared device')
      if (opened && first - opened < NEW_ACCOUNT) signs.push('new account')
      if (received >= 1000 && this.returns(id)) signs.push('round trip')
    }
    const facts = {
      received,
      sent: sum(outgoing),
      passedOn,
      sharedWith,
      signs
    }
    this.facts.set(id, facts)
    return facts
  }

  isFlagged(id: string): boolean {
    return this.factsOf(id).signs.length >= 2
  }

  private returns(id: string): boolean {
    const { links } = this.trace(id, 'out')
    return links.some((link) => this.links.get(link)!.target === id)
  }

  /**
   * Follows money through time. What an account receives can explain what it
   * sends within the next 48 hours, up to the same sum. A plain path search
   * would also follow payments that were made before, or with other money.
   */
  trace(from: string, direction: 'out' | 'in'): Trace {
    const forward = direction === 'out'
    const payments = [...this.links.values()]
      .flatMap((link) =>
        link.type === 'payment'
          ? link.payments.map((payment) => ({ link, payment }))
          : []
      )
      .sort((a, b) => a.payment.time - b.payment.time)
    // Tracing back is the same walk with time and direction reversed.
    if (!forward) payments.reverse()

    const nodes = new Set([from])
    const amounts = new Map<string, number>()
    const waiting = new Map<string, Payment[]>()
    let [start, end] = [Infinity, -Infinity]
    for (const { link, payment } of payments) {
      const [giver, taker] = forward
        ? [link.source, link.target]
        : [link.target, link.source]
      const moved =
        giver === from
          ? payment.amount
          : take(waiting.get(giver), payment.time, payment.amount)
      if (moved === 0) continue
      nodes.add(taker)
      amounts.set(link.id, (amounts.get(link.id) ?? 0) + moved)
      start = Math.min(start, payment.time)
      end = Math.max(end, payment.time)
      // Shops and employers mix the money of everyone, so a trace ends there.
      if (taker === from || this.entities.get(taker)?.kind !== 'account')
        continue
      const parts = waiting.get(taker) ?? []
      parts.push({ time: payment.time, amount: moved })
      waiting.set(taker, parts)
    }

    const arrived = new Map<string, number>()
    const passed = new Set<string>()
    for (const [id, amount] of amounts) {
      const { source, target } = this.links.get(id)!
      const [giver, taker] = forward ? [source, target] : [target, source]
      passed.add(giver)
      arrived.set(taker, (arrived.get(taker) ?? 0) + amount)
    }
    return {
      from,
      direction,
      nodes: [...nodes],
      links: [...amounts.keys()],
      amounts,
      ends: [...arrived]
        .filter(([id]) => id === from || !passed.has(id))
        .map(([id, amount]) => ({ id, amount }))
        .sort((a, b) => b.amount - a.amount),
      start,
      end
    }
  }

  /**
   * Accounts that belong together. Shared devices, phones and addresses weigh
   * more than payments, and payments to shops hardly count.
   */
  groups(): readonly Group[] {
    if (this.found) return this.found
    const snapshot = createGraphStore<Entity, Link>({
      nodes: [...this.entities.values()].map((data) => ({ id: data.id, data })),
      edges: [...this.links.values()].map((data) => ({ ...data, data }))
    }).snapshot()
    const isAccount = (id: string) => this.entities.get(id)?.kind === 'account'
    const { communities } = optimizeModularity(snapshot, {
      projection: 'undirected',
      weight: ({ data }) =>
        data!.type === 'uses'
          ? 3
          : isAccount(data!.source) && isAccount(data!.target)
            ? 1
            : 0.2
    })
    this.found = communities
      .map(({ nodeIds }) => {
        const nodes = nodeIds.map(String)
        const inside = new Set(nodes)
        const accounts = nodes.filter(isAccount)
        const paidIn = accounts
          .flatMap((id) => this.payments(id, 'in'))
          .filter(({ link }) => !inside.has(link.source))
          .map(({ payment }) => payment)
        return {
          nodes,
          accounts,
          flagged: accounts.filter((id) => this.isFlagged(id)).length,
          paidIn: sum(paidIn)
        }
      })
      .sort((a, b) => b.flagged - a.flagged || b.nodes.length - a.nodes.length)
      .map((group, index) => ({
        ...group,
        id: `group-${index + 1}`,
        name: `Group ${index + 1}`
      }))
    return this.found
  }
}

export interface Filters {
  kinds: ReadonlySet<Kind>
  /** Payments between two parties below this sum are hidden. */
  minAmount: number
}

export interface ViewNode extends Entity {
  /** Neighbors that are not in the graph yet. */
  missing: number
  flagged: boolean
}
export type ViewLink = Link & { total: number }

export interface VisibleGraph {
  nodes: RawNode<ViewNode>[]
  edges: RawEdge<ViewLink>[]
}

export const totalOf = (link: Link) =>
  link.type === 'payment' ? sum(link.payments) : 0

/**
 * The opened part of the case after the filters. With a trace, payments show
 * the sum that belongs to it, and `onlyTrace` leaves out everything else.
 */
export function toVisibleGraph(
  data: Case,
  opened: ReadonlySet<string>,
  { kinds, minAmount }: Filters,
  trace: Trace | null = null,
  onlyTrace = false
): VisibleGraph {
  const traced = onlyTrace && trace ? new Set(trace.nodes) : null
  const shown = new Set(
    [...opened].filter((id) =>
      traced ? traced.has(id) : !kinds.has(data.entities.get(id)!.kind)
    )
  )
  const edges = [...data.links.values()]
    .filter(
      (link) =>
        shown.has(link.source) &&
        shown.has(link.target) &&
        (traced
          ? trace!.amounts.has(link.id)
          : link.type === 'uses' || totalOf(link) >= minAmount)
    )
    .map((link) => {
      const total = totalOf(link)
      return {
        id: link.id,
        source: link.source,
        target: link.target,
        directed: link.type === 'payment',
        ...(link.type === 'payment'
          ? { label: formatMoney(trace?.amounts.get(link.id) ?? total) }
          : {}),
        data: { ...link, total }
      }
    })
  const nodes = [...shown].map((id) => {
    const entity = data.entities.get(id)!
    return {
      id,
      label: entity.label,
      data: {
        ...entity,
        missing: traced
          ? 0
          : data.neighbors(id).filter((other) => !opened.has(other)).length,
        flagged: data.isFlagged(id)
      }
    }
  })
  return { nodes, edges }
}
