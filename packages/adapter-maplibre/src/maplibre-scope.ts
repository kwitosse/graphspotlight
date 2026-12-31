/** Own inverse operations before acquisition; late acquisition is guarded by the caller. */
export class GeoScope {
  private readonly cleanups: (() => void)[] = []
  closed = false
  own(cleanup: () => void): void {
    if (this.closed) cleanup()
    else this.cleanups.push(cleanup)
  }
  close(): void {
    if (this.closed) return
    this.closed = true
    const errors: unknown[] = []
    for (const cleanup of this.cleanups.splice(0).reverse())
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Geo resource cleanup failed.')
  }
}
