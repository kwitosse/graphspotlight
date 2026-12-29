interface Entry {
  readonly node: number
  readonly cost: number
  readonly order: number
}

/** Gives back the node with the least cost first, and equal ones as they came. */
export function createQueue() {
  const heap: Entry[] = []
  let sequence = 0
  const less = (a: Entry, b: Entry) =>
    a.cost < b.cost || (a.cost === b.cost && a.order < b.order)
  return {
    push(node: number, cost: number): void {
      const entry = { node, cost, order: sequence++ }
      heap.push(entry)
      let i = heap.length - 1
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (!less(entry, heap[parent])) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = entry
    },
    pop(): Entry | undefined {
      const first = heap[0]
      const last = heap.pop()
      if (last && heap.length) {
        let i = 0
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1
          if (child + 1 < heap.length && less(heap[child + 1], heap[child]))
            child++
          if (!less(heap[child], last)) break
          heap[i] = heap[child]
          i = child
        }
        heap[i] = last
      }
      return first
    }
  }
}
