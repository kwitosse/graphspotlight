/** Diagnostic only. Store locations, never measureText arguments or contexts. */
const ORDINALS = [1, 16, 128, 512, 1024, 2048, 2822, 4096, 8192]
const MAX_TOTAL = 192
const MAX_STACK = 2048
const MAX_FRAMES = 8
type Callable = (this: unknown, ...args: unknown[]) => unknown
interface Bucket {
  render: number
  renderer: number
  calls: number
  samples: number
}
interface Sample {
  render: number
  renderer: number
  ordinal: number
  stack: string
}
function collector(ordinals = ORDINALS, totalCap = MAX_TOTAL) {
  const samples: Sample[] = []
  let capped = 0,
    captureErrors = 0
  return {
    samples,
    get capped() {
      return capped
    },
    get captureErrors() {
      return captureErrors
    },
    record(bucket: Bucket) {
      bucket.calls++
      if (!ordinals.includes(bucket.calls)) return
      if (samples.length >= totalCap || bucket.samples >= ordinals.length) {
        capped++
        return
      }
      try {
        // Drop Error's message: even a future caller must not put text in it.
        const stack = (new Error().stack ?? '')
          .split('\n')
          .slice(1, MAX_FRAMES + 1)
          .join('\n')
          .slice(0, MAX_STACK)
        samples.push({
          render: bucket.render,
          renderer: bucket.renderer,
          ordinal: bucket.calls,
          stack
        })
        bucket.samples++
      } catch {
        captureErrors++
      }
    }
  }
}
function installMethod(
  target: object,
  key: string,
  wrap: (original: Callable) => Callable
) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  const original = Reflect.get(target, key) as Callable
  if (typeof original !== 'function')
    throw new Error(`Missing attribution method: ${key}`)
  Object.defineProperty(target, key, {
    ...descriptor,
    configurable: descriptor?.configurable ?? true,
    writable: descriptor?.writable ?? true,
    value: wrap(original)
  })
  return () => {
    if (descriptor) Object.defineProperty(target, key, descriptor)
    else Reflect.deleteProperty(target, key)
    const restored = Object.getOwnPropertyDescriptor(target, key)
    return descriptor
      ? restored?.value === descriptor.value &&
          restored?.get === descriptor.get &&
          restored?.set === descriptor.set &&
          restored?.writable === descriptor.writable &&
          restored?.enumerable === descriptor.enumerable &&
          restored?.configurable === descriptor.configurable
      : restored === undefined
  }
}
/** Real native forwarding + known caller + saturation + descriptor restoration. */
function preflight(canvas: object) {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) throw new Error('Native attribution preflight needs 2D Canvas')
  const original = Reflect.get(canvas, 'measureText') as Callable
  const expected = (
    Reflect.apply(original, context, ['attribution probe']) as TextMetrics
  ).width
  const probe = collector([1, 2, 3, 4], 2)
  const bucket = { render: -1, renderer: -1, calls: 0, samples: 0 }
  let forwarded = 0
  function knownNativeMeasureCaller() {
    return context!.measureText('attribution probe').width
  }
  Object.defineProperty(knownNativeMeasureCaller, 'name', {
    value: 'knownNativeMeasureCaller'
  })
  const restore = installMethod(
    canvas,
    'measureText',
    (native) =>
      function (...args) {
        probe.record(bucket)
        forwarded++
        return Reflect.apply(native, this, args)
      }
  )
  let widthsMatch = true
  let restored: boolean
  try {
    for (let i = 0; i < 4; i++)
      widthsMatch = knownNativeMeasureCaller() === expected && widthsMatch
  } finally {
    restored = restore()
  }
  return {
    knownCaller: probe.samples.some((sample) =>
      sample.stack.includes('knownNativeMeasureCaller')
    ),
    forwardedExactlyOnce: forwarded === 4 && bucket.calls === 4 && widthsMatch,
    capEnforced:
      probe.samples.length === 2 &&
      probe.capped === 2 &&
      probe.captureErrors === 0,
    restored,
    excludedFromWorkload: true
  }
}
export function installNativeAttribution(canvas: object, renderer: object) {
  const control = preflight(canvas)
  if (
    !control.knownCaller ||
    !control.forwardedExactlyOnce ||
    !control.capEnforced ||
    !control.restored
  )
    throw new Error('Native attribution preflight failed')
  const records = collector()
  const ids = new WeakMap<object, number>()
  const outside = { render: 0, renderer: 0, calls: 0, samples: 0 }
  let active = outside,
    renderCalls = 0,
    rendererCount = 0,
    stopped = false
  const restorers: (() => boolean)[] = []
  let restored = false
  function stop() {
    if (!stopped) {
      stopped = true
      restored = true
      for (const restore of restorers.splice(0).reverse()) {
        try {
          restored = restore() && restored
        } catch {
          restored = false
        }
      }
    }
    return {
      enabled: true,
      control,
      restored,
      renderCalls,
      outsideRenderCalls: outside.calls,
      samples: [...records.samples],
      capped: records.capped,
      captureErrors: records.captureErrors,
      bounds: {
        ordinals: ORDINALS,
        perBucket: ORDINALS.length,
        total: MAX_TOTAL,
        stackCharacters: MAX_STACK,
        stackFrames: MAX_FRAMES
      },
      capturedWithoutErrors: records.captureErrors === 0,
      bounded:
        records.samples.length <= MAX_TOTAL &&
        records.samples.every((row) => row.stack.length <= MAX_STACK)
    }
  }
  try {
    restorers.push(
      installMethod(
        canvas,
        'measureText',
        (original) =>
          function (...args) {
            if (!stopped) records.record(active)
            return Reflect.apply(original, this, args)
          }
      )
    )
    restorers.push(
      installMethod(
        renderer,
        'render',
        (original) =>
          function (...args) {
            const receiver = this as object
            let id = ids.get(receiver)
            if (id === undefined) {
              id = ++rendererCount
              ids.set(receiver, id)
            }
            const previous = active
            active = {
              render: ++renderCalls,
              renderer: id,
              calls: 0,
              samples: 0
            }
            try {
              return Reflect.apply(original, this, args)
            } finally {
              active = previous
            }
          }
      )
    )
  } catch (error) {
    stop()
    throw error
  }
  return { stop }
}
