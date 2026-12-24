import type { Component } from 'svelte'
import type { GraphTimelineExports, GraphTimelineProps } from './props.js'

type Exports = GraphTimelineExports & Record<string, unknown>
declare const GraphTimeline: Component<GraphTimelineProps, Exports>
export default GraphTimeline
