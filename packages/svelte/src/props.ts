import type { GraphEvent, RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import type { SelectionState } from '@graphspotlight/interactions'
import type { GraphLayout } from '@graphspotlight/layouts'
import type { ViewportState } from '@graphspotlight/renderer'

export interface GraphProps {
  readonly graph: RawGraph
  /** Creates a layout owned by this mounted component. */
  readonly createLayout?: () => GraphLayout & { dispose?(): void }
  readonly ariaLabel?: string
  readonly onready?: (engine: GraphEngine) => void
  readonly ongraphEvent?: (event: GraphEvent) => void
  readonly onselectionChange?: (selection: SelectionState) => void
  readonly onviewportChange?: (viewport: ViewportState) => void
  readonly onerror?: (error: unknown) => void
}
