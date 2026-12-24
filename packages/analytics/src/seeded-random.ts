/** Deterministic numbers in [0, 1) for reproducible analyses. */
export function createSeededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export const isSeed = (value: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= 0xffffffff
