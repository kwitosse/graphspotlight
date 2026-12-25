/** Pure, immutable base-appearance scale models. The engine and the bindings draw their legends. */
export interface ScaleLegendEntry<Input, Output> {
  readonly kind: 'value' | 'missing'
  readonly input: Input | null
  readonly output: Output
}

export interface StyleScale<Input, Output> {
  readonly map: (input: unknown) => Output
  readonly legend: readonly ScaleLegendEntry<Input, Output>[]
}

export interface NumericScaleOptions {
  readonly domain: readonly [number, number]
  readonly range: readonly [number, number]
  readonly missing: number
  readonly transform?: 'linear' | 'log'
  readonly clamp?: boolean
}

function normalizedDomain(
  domain: readonly [number, number],
  transform: 'linear' | 'log'
): readonly [number, number] {
  if (!['linear', 'log'].includes(transform)) {
    throw new TypeError('Unknown scale transform.')
  }
  if (
    domain.length !== 2 ||
    !domain.every(Number.isFinite) ||
    domain[0] >= domain[1] ||
    (transform === 'log' && domain[0] <= 0)
  ) {
    throw new RangeError(
      'Scale domain must contain two increasing finite values; log values must be positive.'
    )
  }
  if (transform === 'linear') return [...domain]
  const result: readonly [number, number] = [
    Math.log(domain[0]),
    Math.log(domain[1])
  ]
  if (result[0] >= result[1])
    throw new RangeError(
      'Log domain is too narrow for floating-point precision.'
    )
  return result
}

function ratio(value: number, lower: number, upper: number): number {
  // Halving avoids overflow for domains spanning both finite extremes.
  return Number.isFinite(upper - lower)
    ? (value - lower) / (upper - lower)
    : (value / 2 - lower / 2) / (upper / 2 - lower / 2)
}

function interpolate(lower: number, upper: number, t: number): number {
  if (t === 0) return lower
  if (t === 1) return upper
  return (1 - t) * lower + t * upper
}

function makeScale<Output>(
  domain: readonly [number, number],
  missing: Output,
  transform: 'linear' | 'log',
  clamp: boolean,
  project: (t: number) => Output
): StyleScale<number, Output> {
  const [lower, upper] = normalizedDomain(domain, transform)
  const [start, end] = domain
  const map = (input: unknown): Output => {
    if (
      typeof input !== 'number' ||
      !Number.isFinite(input) ||
      (transform === 'log' && input <= 0)
    )
      return missing
    if (clamp && input <= start) return project(0)
    if (clamp && input >= end) return project(1)
    const t = ratio(transform === 'log' ? Math.log(input) : input, lower, upper)
    return Number.isFinite(t) ? project(t) : missing
  }
  const middle =
    transform === 'log'
      ? Math.exp(interpolate(lower, upper, 0.5))
      : interpolate(start, end, 0.5)
  const legend = [start, middle, end].map((input) =>
    Object.freeze({ kind: 'value' as const, input, output: map(input) })
  )
  return Object.freeze({
    map,
    legend: Object.freeze([
      ...legend,
      Object.freeze({ kind: 'missing' as const, input: null, output: missing })
    ])
  })
}

/** Map a metric to a scalar such as stroke width or opacity. */
export function createNumericStyleScale(
  options: NumericScaleOptions
): StyleScale<number, number> {
  const { domain, range, missing, transform = 'linear', clamp = true } = options
  if (
    range.length !== 2 ||
    !range.every(Number.isFinite) ||
    !Number.isFinite(missing)
  )
    throw new RangeError('Numeric outputs must be finite.')
  const [start, end] = range
  return makeScale(domain, missing, transform, clamp, (t) => {
    const output = interpolate(start, end, t)
    return Number.isFinite(output) ? output : missing
  })
}

/** Area interpolation makes circle area, rather than radius, encode a metric. */
export function createRadiusStyleScale(
  options: NumericScaleOptions & {
    readonly encoding?: 'radius' | 'area'
  }
): StyleScale<number, number> {
  const {
    range,
    missing,
    encoding = 'area',
    transform = 'linear',
    clamp = true
  } = options
  if (
    !['radius', 'area'].includes(encoding) ||
    range.length !== 2 ||
    !range.every((v) => Number.isFinite(v) && v >= 0) ||
    !Number.isFinite(missing) ||
    missing < 0
  )
    throw new RangeError(
      'Radius outputs must be nonnegative and finite; encoding must be radius or area.'
    )
  const [start, end] = range
  const maximum = Math.max(start, end)
  return makeScale(options.domain, missing, transform, clamp, (t) => {
    // Normalize before squaring, so finite large radii remain representable.
    const output =
      encoding === 'radius'
        ? interpolate(start, end, t)
        : maximum === 0
          ? 0
          : maximum *
            Math.sqrt(
              interpolate((start / maximum) ** 2, (end / maximum) ** 2, t)
            )
    return Number.isFinite(output) && output >= 0 ? output : missing
  })
}

export interface ColorScaleOptions {
  readonly domain: readonly [number, number]
  readonly range: readonly [string, string]
  readonly missing: string
  readonly transform?: 'linear' | 'log'
}

/** Interpolate sRGB hex channels (not a perceptually uniform color space). */
export function createColorStyleScale(
  options: ColorScaleOptions
): StyleScale<number, string> {
  const { range, missing, transform = 'linear' } = options
  if (
    range.length !== 2 ||
    !range.every((value) => /^#[0-9a-f]{6}$/i.test(value)) ||
    typeof missing !== 'string' ||
    !missing.trim()
  )
    throw new TypeError(
      'Color range must use six-digit hex; missing color must be nonempty.'
    )
  const channels = range.map((value) =>
    [1, 3, 5].map((offset) => parseInt(value.slice(offset, offset + 2), 16))
  )
  return makeScale(
    options.domain,
    missing,
    transform,
    true,
    (t) =>
      '#' +
      channels[0]
        .map((channel, i) =>
          Math.round(interpolate(channel, channels[1][i], t))
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
  )
}

/** Explicit categories never grow or cycle colors as unseen values arrive. */
export function createCategoricalStyleScale(options: {
  readonly categories: readonly string[]
  readonly colors: readonly string[]
  readonly missing: string
}): StyleScale<string, string> {
  const { categories, colors, missing } = options
  if (
    categories.length !== colors.length ||
    new Set(categories).size !== categories.length ||
    !categories.every((value) => typeof value === 'string') ||
    !colors.every((value) => typeof value === 'string' && value.trim()) ||
    typeof missing !== 'string' ||
    !missing.trim()
  )
    throw new TypeError(
      'Categories must be unique and each must have one nonempty color.'
    )
  const values = new Map(categories.map((category, i) => [category, colors[i]]))
  const map = (input: unknown) =>
    typeof input === 'string' ? (values.get(input) ?? missing) : missing
  const legend = categories.map((input) =>
    Object.freeze({ kind: 'value' as const, input, output: map(input) })
  )
  return Object.freeze({
    map,
    legend: Object.freeze([
      ...legend,
      Object.freeze({ kind: 'missing' as const, input: null, output: missing })
    ])
  })
}
