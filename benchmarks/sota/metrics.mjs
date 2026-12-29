// Turns raw task results into flat metrics that can be compared:
// { area, case, library, metric, value, unit, exact, noise? }. Lower is always
// better. `exact` metrics are the same on every computer.
const REFERENCE = 'graphology'

export function flatten({ area, name, options, result }) {
  const list = []
  const library = options.library ?? 'graphspotlight'
  const push = (metric, value, unit, exact = false, by = library) => {
    if (Number.isFinite(value))
      list.push({ area, case: name, library: by, metric, value, unit, exact })
  }
  const quality = (values, prefix = '') => {
    for (const metric of [
      'crossings',
      'overlaps',
      'throughNodes',
      'throughGroups',
      'stress',
      'edgeLengthVariation',
      'bendsPerEdge',
      'areaPerNode'
    ])
      push(prefix + metric, values[metric], '', true)
    // The only one where more is better, so this is its gap to the ideal.
    push(`${prefix}angularLoss`, 1 - values.angularResolution, '', true)
  }
  switch (options.task) {
    case 'core':
      push('load', result.load.median, 'ms')
      push('heap', result.heapMB, 'MB')
      push('batch of 1,000', result.batch.median, 'ms')
      for (const [operation, { median }] of Object.entries(result.operations))
        push(operation, median, 'µs')
      break
    case 'layout':
      push('time', result.ms.median, 'ms')
      push('longest block', result.longestBlockMs, 'ms')
      push('not repeatable', result.repeats ? 0 : 1, '', true)
      quality(result.quality)
      break
    case 'routing':
      push('time', result.ms?.median, 'ms')
      push('time again', result.againMs?.median, 'ms')
      push('time after a drag', result.drag?.ms.median, 'ms')
      push('without a way', result.edges - result.routed, '', true)
      push('sharedLength', result.sharedLength, '', true)
      push('joinedLength', result.joinedLength, '', true)
      quality(result.quality)
      break
    case 'stability':
      push('time', result.ms.median, 'ms')
      push('meanMove', result.meanMove, 'edges', true)
      push('p95Move', result.p95Move, 'edges', true)
      push('maxMove', result.maxMove, 'edges', true)
      push('stress against fresh', result.stressAgainstFresh, '', true)
      push('crossings against fresh', result.crossingsAgainstFresh, '', true)
      if (result.tidied) {
        const { tidied } = result
        push(
          'crossings against fresh, tidied',
          tidied.crossingsAgainstFresh,
          '',
          true
        )
        push('meanMove of a tidying step', tidied.meanMove, 'edges', true)
        push('all tidying steps', tidied.ms.total, 'ms')
      }
      push('overlaps', result.quality.overlaps, '', true)
      break
    case 'analysis':
      push('time', result.ms.median, 'ms')
      push('time', result.referenceMs.median, 'ms', false, REFERENCE)
      push('difference', result.largestRelativeDifference, '', true)
      if (name.startsWith('communities')) {
        push('modularity loss', 1 - result.value, '', true)
        push('modularity loss', 1 - result.referenceValue, '', true, REFERENCE)
      }
      break
    case 'navigation':
      for (const [name, { steps, solved, ms }] of Object.entries(
        result.tasks
      )) {
        // Whether a button is covered can depend on the speed of a zoom.
        push(`${name}, steps`, steps, '')
        push(`${name}, unsolved`, solved ? 0 : 1, '', true)
        push(`${name}, waiting`, ms.median, 'ms')
      }
      break
    case 'browser':
      if (options.mode === 'labels') {
        for (const [zoom, { overlaps }] of Object.entries(result.overlaps))
          push(`overlaps at ${zoom}`, overlaps, '', true)
        push('lost while zooming in', result.lost, '', true)
      } else if (options.mode === 'leak')
        push('per create and destroy', Math.max(0, result.perCycleKB), 'KB')
      else {
        push('first image', result.firstMs.median, 'ms')
        push('heap', result.heapMB, 'MB')
        if (area === 'memory') push('memory', result.memoryMB, 'MB')
        for (const [action, values] of Object.entries(result.actions)) {
          push(`${action} script`, values.scriptMs, 'ms')
          push(`${action} frame p95`, values.frameMs?.p95, 'ms')
          if (action === 'idle') push('idle work', values.busyMs, 'ms/s')
        }
      }
      break
    case 'input':
      for (const [action, { delayMs, workMs }] of Object.entries(
        result.actions
      )) {
        push(`${action} script p95`, workMs.p95, 'ms')
        push(`${action} frame p95`, delayMs.p95, 'ms')
      }
      break
    case 'updates':
      push('change a node, script', result.scriptMs.change, 'ms')
      push('add 5 nodes, script', result.scriptMs.add, 'ms')
      if (result.scriptMs.addUnplaced !== undefined) {
        push(
          'add 5 without a place, main thread',
          result.busyMs.addUnplaced,
          'ms'
        )
        push('remove 5 nodes, main thread', result.busyMs.remove, 'ms')
        push('replace 5 nodes, main thread', result.busyMs.replace, 'ms')
      }
      break
    case 'cards':
      for (const [action, { scriptMs, busyMs }] of Object.entries(
        result.actions
      )) {
        push(`${action} script`, scriptMs, 'ms')
        push(`${action} main thread`, busyMs, 'ms')
      }
      break
    case 'live-data':
      push('script per frame', result.scriptMs, 'ms')
      push('pointer delay p95', result.delayMs.p95, 'ms')
      push('lost pointer moves', result.lostMoves, '')
      push('moved nodes', result.moved, '')
      push('memory per new node', result.heapPerNodeKB, 'KB')
      break
    case 'size':
      for (const [component, { vite }] of Object.entries(result.bundles))
        push(`${component} first download`, vite.first, 'KB', true)
      for (const [name, kilobytes] of Object.entries(result.packages))
        push(`package ${name}`, kilobytes, 'KB', true)
  }
  return list
}

const INDEX_METRICS = {
  'layout-layered': [
    'crossings',
    'throughNodes',
    'overlaps',
    'bendsPerEdge',
    'areaPerNode'
  ],
  'layout-grouped': [
    'crossings',
    'throughGroups',
    'throughNodes',
    'overlaps',
    'bendsPerEdge',
    'areaPerNode'
  ],
  'layout-tree': [
    'crossings',
    'throughNodes',
    'overlaps',
    'areaPerNode',
    'angularLoss'
  ],
  'layout-force': [
    'crossings',
    'overlaps',
    'throughNodes',
    'stress',
    'edgeLengthVariation'
  ]
}
/** So that a perfect 0 does not divide, and 0 against 1 is no landslide. */
const FLOOR = {
  bendsPerEdge: 0.1,
  stress: 0.01,
  edgeLengthVariation: 0.05,
  areaPerNode: 1,
  angularLoss: 0.05
}

/**
 * Quality index of a layout: geometric mean of own value / best reference value
 * over all graphs and metrics. 1 is as good as the best reference in every
 * metric at once, below 1 is better, and lower is better.
 */
export function qualityIndex(metrics, area, library, isOwn) {
  const logs = []
  const of = metrics.filter((metric) => metric.area === area)
  for (const own of of) {
    if (own.library !== library || !INDEX_METRICS[area].includes(own.metric))
      continue
    const best = Math.min(
      ...of
        .filter(
          (other) =>
            other.case === own.case &&
            other.metric === own.metric &&
            other.library !== library &&
            !isOwn(other.library)
        )
        .map(({ value }) => value)
    )
    if (!Number.isFinite(best)) continue
    const floor = FLOOR[own.metric] ?? 5
    logs.push(Math.log((own.value + floor) / (best + floor)))
  }
  if (logs.length === 0) return null
  return Math.exp(logs.reduce((sum, value) => sum + value, 0) / logs.length)
}

export const qualityAreas = Object.keys(INDEX_METRICS)
