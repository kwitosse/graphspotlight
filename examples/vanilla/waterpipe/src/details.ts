export interface LinkDescription {
  readonly id: string
  readonly name: string
  readonly route: string
  readonly utilization: string
  /** False when a view filter hides the pipe. */
  readonly visible: boolean
}

export interface LinkDetailsOptions {
  readonly dialog: HTMLDialogElement
  /** Receives focus when the opener left the document while the dialog was open. */
  readonly fallback: HTMLElement
  readonly describe: (id: string) => LinkDescription | undefined
}

/** One modal inspector shared by the pipe action and the link list. */
export function createLinkDetails(options: LinkDetailsOptions) {
  const { dialog, fallback } = options
  const field = (name: string) =>
    dialog.querySelector<HTMLElement>(`[data-field="${name}"]`)!
  let opener: HTMLElement | undefined

  dialog.addEventListener('close', () => {
    const target = opener?.isConnected ? opener : fallback
    opener = undefined
    target.focus({ preventScroll: true })
  })

  return {
    open(id: string, trigger: HTMLElement): void {
      const link = options.describe(id)
      dialog.dataset.edge = id
      field('name').textContent = link?.name ?? 'Link removed'
      field('id').textContent = id
      field('route').textContent = link?.route ?? '–'
      field('utilization').textContent = link?.utilization ?? '–'
      field('visibility').textContent = !link
        ? 'Removed'
        : link.visible
          ? 'Shown'
          : 'Hidden by filter'
      opener = trigger
      if (!dialog.open) dialog.showModal()
    },
    close(): void {
      if (dialog.open) dialog.close()
    }
  }
}
