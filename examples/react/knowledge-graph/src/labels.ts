export function loadLabel(missing: number): string {
  return `Load ${missing} more ${missing === 1 ? 'relationship' : 'relationships'}`
}
