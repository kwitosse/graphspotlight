export interface Service {
  id: string
  status: 'ok' | 'slow' | 'down'
  since: string
}
export type Call = [from: string, to: string]
export interface State {
  services: Service[]
  calls: Call[]
}
/** `set` adds a service or replaces it. `calls` belong to an added one. */
export type Change = { set: Service; calls?: Call[] } | { remove: string }

export function apply({ services, calls }: State, change: Change): State {
  if ('remove' in change)
    return {
      services: services.filter(({ id }) => id !== change.remove),
      calls: calls.filter((call) => !call.includes(change.remove))
    }
  const { set, calls: added = [] } = change
  return services.some(({ id }) => id === set.id)
    ? {
        services: services.map((old) => (old.id === set.id ? set : old)),
        calls
      }
    : { services: [...services, set], calls: [...calls, ...added] }
}

export type Send = (event: string, data: unknown, id?: string) => void

export function createFeed(state: State) {
  const run = Date.now().toString(36) // Different after every restart.
  const log: Change[] = []
  const clients = new Set<Send>()
  let count = 0

  return {
    state: () => state,
    publish(change: Change) {
      state = apply(state, change)
      count += 1
      log.push(change)
      if (log.length > 1000) log.shift()
      for (const send of clients) send('change', change, `${run}-${count}`)
    },
    /** Sends what the client has missed, then every new change. */
    subscribe(lastId: string, send: Send) {
      const [lastRun, lastCount] = lastId.split('-')
      const missed = count - Number(lastCount)
      if (lastRun === run && missed <= log.length)
        for (let left = missed; left > 0; left--)
          send('change', log.at(-left), `${run}-${count - left + 1}`)
      else send('snapshot', state, `${run}-${count}`)
      send('ping', null)
      clients.add(send)
      return () => clients.delete(send)
    }
  }
}
