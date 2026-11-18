/** Bound active HTTP requests, including body reads; queued work holds no slot. */
export function createRequestQueue(limit = 4) {
  if (!Number.isInteger(limit) || limit < 1)
    throw new RangeError('Request concurrency must be a positive integer.')
  let active = 0
  let cursor = 0
  const pending = []
  const pump = () => {
    while (active < limit && cursor < pending.length) {
      const { operation, resolve, reject } = pending[cursor++]
      if (cursor === pending.length) {
        pending.length = 0
        cursor = 0
      }
      active++
      Promise.resolve()
        .then(operation)
        .then(resolve, reject)
        .finally(() => {
          active--
          pump()
        })
    }
  }
  return (operation) =>
    new Promise((resolve, reject) => {
      pending.push({ operation, resolve, reject })
      pump()
    })
}
