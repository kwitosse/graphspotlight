import * as React from 'react'
import type {
  GraphResultListState,
  GraphResultListOptions,
  GraphResultListHandle
} from '@graphspotlight/interactions'
import { attachGraphResultList } from '@graphspotlight/interactions/internal'

export interface GraphResultListProps extends GraphResultListOptions {
  readonly state: GraphResultListState
  readonly className?: string
}
/** Thin React lifecycle binding over the same native, framework-independent presenter. */
export function GraphResultList(
  props: GraphResultListProps
): React.ReactElement {
  const root = React.useRef<HTMLDivElement | null>(null)
  const handle = React.useRef<GraphResultListHandle | null>(null)
  const callback = React.useRef(props.onActivate)
  callback.current = props.onActivate
  React.useEffect(() => {
    if (!root.current) return
    const mounted = attachGraphResultList(root.current, {
      label: props.label,
      ...(callback.current
        ? { onActivate: (target) => callback.current?.(target) }
        : {})
    })
    handle.current = mounted
    mounted.update(props.state)
    return () => {
      mounted.dispose()
      if (handle.current === mounted) handle.current = null
    }
  }, [props.label, props.onActivate !== undefined])
  React.useEffect(() => {
    handle.current?.update(props.state)
  }, [props.state])
  return React.createElement('div', { ref: root, className: props.className })
}
