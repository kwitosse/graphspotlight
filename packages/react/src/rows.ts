import * as React from 'react'
import type { GraphId } from '@graphspotlight/core'
import {
  createGraphRows,
  ROW_ATTRIBUTE,
  type GraphRows
} from '@graphspotlight/engine/internal'

/** The card around a row. Null outside `renderNode`. */
export const CardContext = React.createContext<{
  readonly id: GraphId
  readonly nodeSelected: boolean
  readonly rows: (create: typeof createGraphRows) => GraphRows
} | null>(null)

export interface GraphRowProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'id'
> {
  /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
  readonly id: string
  /** `false` leaves clicks and keys to the card. Defaults to true. */
  readonly selectable?: boolean
  readonly children?: React.ReactNode
}

const nothing = () => () => {}

/**
 * A row of a card in `renderNode` that edges can connect to. An edge names it
 * in its attributes `sourceRow` and `targetRow`. The line ends beside the row
 * and follows when the card changes.
 *
 * A click on a row highlights everything that leads to it and everything that
 * it leads to. Style the rows with `[data-selected]` and `[data-on-path]`. In a
 * selected node, the Tab key reaches the rows, and Enter selects one.
 */
export function GraphRow({
  id,
  selectable = true,
  children,
  onKeyDown,
  onFocus,
  ...props
}: GraphRowProps): React.ReactElement {
  const card = React.useContext(CardContext)
  const rows = card?.rows(createGraphRows)
  const key = String(card?.id)
  const read = () => rows?.mark(key, id) ?? 0
  const mark = React.useSyncExternalStore(
    rows?.subscribe ?? nothing,
    read,
    read
  )
  const useMeasureEffect =
    typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect
  // Any render can move the row within its card.
  useMeasureEffect(() => {
    rows?.touch()
    return () => rows?.touch()
  })
  const isSelected = (mark & 4) > 0
  const isButton = selectable && (mark & 1) > 0
  const row = card && { nodeId: card.id, rowId: id }
  return React.createElement(
    'div',
    {
      ...props,
      [ROW_ATTRIBUTE]: id,
      'data-selected': isSelected || undefined,
      'data-on-path': (mark & 2) > 0 || undefined,
      ...(isButton && {
        'data-selectable': true,
        role: 'button',
        'aria-pressed': isSelected,
        // Hundreds of rows would be too many stops for the Tab key.
        tabIndex: card!.nodeSelected || isSelected ? 0 : -1
      }),
      onFocus: (event: React.FocusEvent<HTMLDivElement>) => {
        onFocus?.(event)
        if (isButton && event.target === event.currentTarget)
          rows!.reveal(event.currentTarget)
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event)
        if (
          !isButton ||
          event.defaultPrevented ||
          event.target !== event.currentTarget
        )
          return
        const isToggle = event.key === 'Enter' || event.key === ' '
        if (!isToggle && !(event.key === 'Escape' && isSelected)) return
        event.preventDefault()
        event.stopPropagation()
        rows!.select(isToggle && !isSelected ? row : null)
      }
    },
    children
  )
}
