/** The step that the address after `#` points to, as an index. */
export function readPlace(hash: string, count: number): number | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('step') ?? ''
  const step = /^\d{1,6}$/.test(value) ? Number(value) : 0
  return step >= 1 && step <= count ? step - 1 : null
}
export const writePlace = (index: number) => `#step=${index + 1}`
