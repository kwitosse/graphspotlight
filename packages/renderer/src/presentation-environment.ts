/** One mounted visibility/media scope for renderer presentation runtimes. */
export class PresentationEnvironment {
  private document: Document | null = null
  private enabled = false
  private generation = 0
  private cleanups: (() => void)[] = []
  hidden = false
  reduced = false
  constructor(private readonly changed: () => void) {}
  mount(document: Document): void {
    this.generation++
    this.document = document
    this.setup()
  }
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return
    this.enabled = enabled
    this.generation++
    this.setup()
  }
  unmount(): void {
    this.document = null
    this.generation++
    this.close()
  }
  private close(): void {
    const cleanups = this.cleanups
    this.cleanups = []
    const errors: unknown[] = []
    for (const cleanup of cleanups.reverse())
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(
        errors,
        'Presentation environment cleanup failed.'
      )
  }
  private setup(): void {
    const setupGeneration = this.generation
    this.close()
    if (this.generation !== setupGeneration) return
    this.hidden = false
    this.reduced = false
    const document = this.document,
      generation = this.generation
    if (!document || !this.enabled) return
    const media = document.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    )
    if (this.document !== document || this.generation !== generation) return
    const scope = this.cleanups
    const current = () =>
      this.document === document && this.generation === generation
    const update = () => {
      if (this.document !== document || this.generation !== generation) return
      const hidden = document.hidden === true,
        reduced = media?.matches === true
      if (hidden === this.hidden && reduced === this.reduced) return
      this.hidden = hidden
      this.reduced = reduced
      this.changed()
    }
    this.hidden = document.hidden === true
    this.reduced = media?.matches === true
    try {
      if (typeof document.addEventListener === 'function') {
        this.cleanups.push(() =>
          document.removeEventListener('visibilitychange', update)
        )
        document.addEventListener('visibilitychange', update)
      }
      if (!current()) return
      if (typeof media?.addEventListener === 'function') {
        this.cleanups.push(() => media.removeEventListener('change', update))
        media.addEventListener('change', update)
      } else if (typeof media?.addListener === 'function') {
        this.cleanups.push(() => media.removeListener(update))
        media.addListener(update)
      }
    } catch (error) {
      try {
        if (this.cleanups === scope) this.close()
      } catch {
        /* Preserve setup failure after releasing sibling resources. */
      }
      throw error
    }
  }
}
