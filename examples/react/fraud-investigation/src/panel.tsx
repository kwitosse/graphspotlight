import type { ReactNode } from 'react'
import type { CaseState } from './app'
import {
  totalOf,
  type Case,
  type Facts,
  type Group,
  type Link,
  type Sign,
  type Trace
} from './case'
import {
  formatDay,
  formatDuration,
  formatMoment,
  formatMoney,
  plural
} from './format'
import { KindIcon, KINDS } from './kinds'

export interface PanelProps {
  data: Case
  state: CaseState
  /** Accounts that belong to the case file. */
  file: ReadonlySet<string>
  onShow(id: string): void
  onShowLink(id: string): void
  onOverview(): void
  onExpand(id: string): void
  onFollow(id: string, direction: 'out' | 'in'): void
  onGroup(id: string): void
  onFile(accounts: ReadonlySet<string>): void
  onDownload(csv: string): void
}

const percent = (share: number) => `${Math.round(share * 100)} %`

const explain: Record<Sign, (facts: Facts) => string> = {
  'passes on': ({ passedOn }) =>
    `${percent(passedOn)} of the money left within 48 hours`,
  'shared device': ({ sharedWith }) =>
    `Shares a device with ${plural(sharedWith, 'other account')}`,
  'new account': () => 'First money came in less than 30 days after opening',
  'round trip': () => 'Money that left the account came back'
}

export function Panel(props: PanelProps) {
  const { data, state } = props
  const { selection, trace } = state
  const group = data.groups().find(({ id }) => id === state.group)
  const link =
    selection?.type === 'link' ? data.links.get(selection.id) : undefined
  const isOverview = !group && !link && !selection && !trace
  return (
    <section className="side" aria-label="Details">
      {!isOverview && (
        <button
          type="button"
          className="button quiet back"
          onClick={props.onOverview}
        >
          ← Overview
        </button>
      )}
      {trace && <TraceCard {...props} trace={trace} />}
      {group ? (
        <GroupDetails {...props} group={group} />
      ) : link ? (
        <LinkDetails {...props} link={link} />
      ) : selection ? (
        <PartyDetails {...props} id={selection.id} />
      ) : (
        !trace && <Overview {...props} />
      )}
    </section>
  )
}

function Overview(props: PanelProps) {
  const { data, state, file } = props
  const flagged = [...state.opened]
    .filter((id) => data.isFlagged(id))
    .sort((a, b) => data.factsOf(b).received - data.factsOf(a).received)
  const found = data.groups().filter((group) => group.flagged > 0)
  const others = data.groups().length - found.length
  return (
    <>
      <h2 className="total">
        <strong>{flagged.length}</strong>{' '}
        {flagged.length === 1 ? 'account' : 'accounts'} with warning signs
      </h2>
      <p className="note">
        {state.opened.size} of {data.entities.size} parties of the case are in
        the graph.
      </p>

      <h3>Groups in the whole case</h3>
      <ul className="rows">
        {found.map((group) => (
          <li key={group.id}>
            <button type="button" onClick={() => props.onGroup(group.id)}>
              <span>
                {group.name}
                <small>
                  {group.flagged} of {plural(group.accounts.length, 'account')}{' '}
                  with signs
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="note">
        {others} other groups show no warning signs. A group is a set of
        accounts that share devices, phones or addresses, or pay each other.
      </p>

      {flagged.length > 0 && (
        <Parties
          {...props}
          title="In the graph, with warning signs"
          ids={flagged}
          value={(id) => formatMoney(data.factsOf(id).received)}
        />
      )}

      <h3>Case file</h3>
      {file.size === 0 ? (
        <p className="note">
          Empty. Select an account or a group to add it here.
        </p>
      ) : (
        <>
          <ul className="rows">
            {[...file].map((id) => (
              <li key={id}>
                <PartyButton {...props} id={id} />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button wide"
            onClick={() => props.onDownload(toCsv(data, file))}
          >
            Download as CSV
          </button>
        </>
      )}
    </>
  )
}

function TraceCard({
  data,
  trace,
  onShow
}: PanelProps & { trace: Trace }): ReactNode {
  const out = trace.direction === 'out'
  const total = trace.ends.reduce((sum, { amount }) => sum + amount, 0)
  if (trace.links.length === 0)
    return (
      <p className="trace">
        {out
          ? `No payment left ${data.name(trace.from)}.`
          : `No payment reached ${data.name(trace.from)}.`}
      </p>
    )
  return (
    <div className="trace">
      <h2>{out ? 'Where the money went' : 'Where the money came from'}</h2>
      <p>
        {formatMoney(total)} through{' '}
        {plural(
          trace.nodes.filter((id) => data.entities.get(id)!.kind === 'account')
            .length,
          'account'
        )}{' '}
        in {formatDuration(trace.end - trace.start)}, from{' '}
        {formatMoment(trace.start)} to {formatMoment(trace.end)}.
      </p>
      <ul className="rows">
        {trace.ends.slice(0, 10).map(({ id, amount }) => (
          <li key={id}>
            <button type="button" onClick={() => onShow(id)}>
              <KindIcon
                kind={data.entities.get(id)!.kind}
                flagged={data.isFlagged(id)}
              />
              <span>{data.name(id)}</span>
              <b>{formatMoney(amount)}</b>
            </button>
          </li>
        ))}
      </ul>
      <p className="note">
        Counts a payment only if it {out ? 'left' : 'came in'} within 48 hours{' '}
        {out ? 'after' : 'before'} the money before it, and only up to that sum.
      </p>
    </div>
  )
}

function PartyDetails(props: PanelProps & { id: string }) {
  const { data, id, state, file } = props
  const { kind, label, opened } = data.entities.get(id)!
  const facts = data.factsOf(id)
  const isAccount = kind === 'account'
  const links = data.linksAt(id)
  const missing = data
    .neighbors(id)
    .filter((other) => !state.opened.has(other)).length
  const incoming = links.filter(
    (link) => link.type === 'payment' && link.target === id
  )
  const outgoing = links.filter(
    (link) => link.type === 'payment' && link.source === id
  )
  const uses = links.filter(({ type }) => type === 'uses')
  return (
    <>
      <p className="kind">
        <KindIcon kind={kind} flagged={data.isFlagged(id)} />
        {KINDS[kind].one}
      </p>
      <h2>{label}</h2>
      {(facts.received > 0 || facts.sent > 0) && (
        <dl>
          {opened && (
            <div>
              <dt>Opened</dt>
              <dd>
                {new Date(opened).getUTCFullYear() < 2026
                  ? new Date(opened).getUTCFullYear()
                  : formatDay(opened)}
              </dd>
            </div>
          )}
          <div>
            <dt>Received</dt>
            <dd>{formatMoney(facts.received)}</dd>
          </div>
          <div>
            <dt>Sent</dt>
            <dd>{formatMoney(facts.sent)}</dd>
          </div>
        </dl>
      )}
      {isAccount && (
        <>
          <h3>Warning signs</h3>
          {facts.signs.length === 0 ? (
            <p className="note">None of the four rules applies.</p>
          ) : (
            <ul className="signs">
              {facts.signs.map((sign) => (
                <li key={sign}>{explain[sign](facts)}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="actions">
        {missing > 0 && (
          <button
            type="button"
            className="button"
            onClick={() => props.onExpand(id)}
          >
            Open {missing} more
          </button>
        )}
        {isAccount && (
          <>
            <button
              type="button"
              className="button"
              onClick={() => props.onFollow(id, 'out')}
            >
              Follow the money
            </button>
            <button
              type="button"
              className="button"
              onClick={() => props.onFollow(id, 'in')}
            >
              Trace it back
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={file.has(id)}
              onClick={() => {
                const next = new Set(file)
                if (!next.delete(id)) next.add(id)
                props.onFile(next)
              }}
            >
              {file.has(id) ? 'Remove from case file' : 'Add to case file'}
            </button>
          </>
        )}
      </div>
      <Payments {...props} title="Money from" links={incoming} end="source" />
      <Payments {...props} title="Money to" links={outgoing} end="target" />
      {uses.length > 0 && (
        <Parties
          {...props}
          title={isAccount ? 'Uses' : 'Used by'}
          ids={uses.map(({ source, target }) =>
            source === id ? target : source
          )}
        />
      )}
    </>
  )
}

function LinkDetails(props: PanelProps & { link: Link }) {
  const { data, link } = props
  return (
    <>
      <p className="kind">
        {link.type === 'payment' ? 'Payments' : 'Shared detail'}
      </p>
      <h2>
        {link.type === 'payment'
          ? formatMoney(totalOf(link))
          : data.name(link.target)}
      </h2>
      <Parties
        {...props}
        title={link.type === 'payment' ? 'From and to' : 'Account and detail'}
        ids={[link.source, link.target]}
      />
      {link.type === 'payment' && (
        <>
          <h3>{plural(link.payments.length, 'payment')}</h3>
          <table>
            <thead className="sr-only">
              <tr>
                <th>Time</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {link.payments.map(({ time, amount }, index) => (
                <tr key={index}>
                  <td>{formatMoment(time)}</td>
                  <td>{formatMoney(amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}

function GroupDetails(props: PanelProps & { group: Group }) {
  const { data, group, file } = props
  const shared = group.nodes.filter(
    (id) =>
      ['device', 'phone', 'address'].includes(data.entities.get(id)!.kind) &&
      data.neighbors(id).length > 1
  )
  const missing = group.accounts.filter((id) => !file.has(id))
  return (
    <>
      <p className="kind">Group</p>
      <h2>{group.name}</h2>
      <dl>
        <div>
          <dt>Accounts</dt>
          <dd>{group.accounts.length}</dd>
        </div>
        <div>
          <dt>With warning signs</dt>
          <dd>{group.flagged}</dd>
        </div>
        <div>
          <dt>Paid in from outside</dt>
          <dd>{formatMoney(group.paidIn)}</dd>
        </div>
      </dl>
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={missing.length === 0}
          onClick={() => props.onFile(new Set([...file, ...missing]))}
        >
          {missing.length === 0
            ? 'All in the case file'
            : `Add ${plural(missing.length, 'account')} to case file`}
        </button>
      </div>
      {shared.length > 0 && (
        <Parties
          {...props}
          title="What they share"
          ids={shared}
          value={(id) => `${data.neighbors(id).length} accounts`}
        />
      )}
      <Parties
        {...props}
        title="Accounts, by money received"
        ids={[...group.accounts].sort(
          (a, b) => data.factsOf(b).received - data.factsOf(a).received
        )}
        value={(id) => formatMoney(data.factsOf(id).received)}
      />
    </>
  )
}

function Payments(
  props: PanelProps & {
    title: string
    links: readonly Link[]
    end: 'source' | 'target'
  }
) {
  const links = [...props.links].sort((a, b) => totalOf(b) - totalOf(a))
  if (links.length === 0) return null
  return (
    <>
      <h3>
        {props.title} <small>{links.length}</small>
      </h3>
      <ul className="rows">
        {links.slice(0, 12).map((link) => (
          <li key={link.id}>
            <button type="button" onClick={() => props.onShowLink(link.id)}>
              <KindIcon
                kind={props.data.entities.get(link[props.end])!.kind}
                flagged={props.data.isFlagged(link[props.end])}
              />
              <span>{props.data.name(link[props.end])}</span>
              <b>{formatMoney(totalOf(link))}</b>
            </button>
          </li>
        ))}
      </ul>
      {links.length > 12 && (
        <p className="note">and {links.length - 12} with smaller sums</p>
      )}
    </>
  )
}

function Parties(
  props: PanelProps & {
    title: string
    ids: readonly string[]
    value?(id: string): string
  }
) {
  return (
    <>
      <h3>{props.title}</h3>
      <ul className="rows">
        {props.ids.map((id) => (
          <li key={id}>
            <PartyButton {...props} id={id} />
          </li>
        ))}
      </ul>
    </>
  )
}

function PartyButton({
  data,
  id,
  onShow,
  value
}: PanelProps & { id: string; value?(id: string): string }) {
  return (
    <button type="button" onClick={() => onShow(id)}>
      <KindIcon
        kind={data.entities.get(id)!.kind}
        flagged={data.isFlagged(id)}
      />
      <span>{data.name(id)}</span>
      {value && <b>{value(id)}</b>}
    </button>
  )
}

export function toCsv(data: Case, accounts: Iterable<string>) {
  const rows = [...accounts].map((id) => {
    const { received, sent, signs } = data.factsOf(id)
    return [data.name(id), received, sent, signs.join('; ')].join(',')
  })
  return ['Account,Received,Sent,Warning signs', ...rows].join('\n') + '\n'
}
