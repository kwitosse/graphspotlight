import type { OutputEmitterRef } from '@angular/core'

/** An output does not tell whether anyone listens. */
export function countListeners<T>(target: OutputEmitterRef<T>): () => number {
  let count = 0
  const { subscribe } = target
  target.subscribe = (listener) => {
    count++
    const subscription = subscribe.call(target, listener)
    return {
      unsubscribe: () => {
        count--
        subscription.unsubscribe()
      }
    }
  }
  return () => count
}
