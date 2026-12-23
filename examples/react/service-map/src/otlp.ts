/**
 * Reads the OTLP/JSON trace format that the OpenTelemetry Collector's file
 * exporter writes: one TracesData object per line, or a single JSON object.
 * https://opentelemetry.io/docs/specs/otel/protocol/file-exporter/
 */
export interface OtlpAttribute {
  key: string
  value?: {
    stringValue?: string
    intValue?: string | number
    doubleValue?: number
    boolValue?: boolean
  }
}
export interface OtlpSpan {
  traceId: string
  spanId: string
  parentSpanId?: string
  name: string
  /** 1 internal, 2 server, 3 client, 4 producer, 5 consumer */
  kind?: number
  startTimeUnixNano: string
  endTimeUnixNano: string
  attributes?: OtlpAttribute[]
  links?: { traceId: string; spanId: string }[]
  /** 0 unset, 1 ok, 2 error */
  status?: { code?: number; message?: string }
}
export interface OtlpTraces {
  resourceSpans?: {
    resource?: { attributes?: OtlpAttribute[] }
    scopeSpans?: { scope?: { name?: string }; spans?: OtlpSpan[] }[]
  }[]
}

export type SpanKind =
  'internal' | 'server' | 'client' | 'producer' | 'consumer'
export type Attributes = Readonly<Record<string, string | number | boolean>>

/** One span with its service name, times in milliseconds. */
export interface Span {
  readonly traceId: string
  readonly spanId: string
  readonly parentSpanId: string | undefined
  readonly service: string
  readonly name: string
  readonly kind: SpanKind
  readonly start: number
  readonly duration: number
  readonly failed: boolean
  readonly message: string | undefined
  readonly attributes: Attributes
  /** Span IDs of linked spans, used by batch consumers. */
  readonly links: readonly { traceId: string; spanId: string }[]
}

const kinds: readonly SpanKind[] = [
  'internal',
  'internal',
  'server',
  'client',
  'producer',
  'consumer'
]

export function readSpans(documents: readonly OtlpTraces[]): Span[] {
  const spans: Span[] = []
  for (const document of documents) {
    for (const { resource, scopeSpans } of document.resourceSpans ?? []) {
      const name = readAttributes(resource?.attributes)['service.name']
      const service = name === undefined ? 'unknown_service' : String(name)
      for (const scope of scopeSpans ?? []) {
        for (const span of scope.spans ?? []) {
          const start = nanosToMs(span.startTimeUnixNano)
          spans.push({
            traceId: span.traceId,
            spanId: span.spanId,
            parentSpanId: span.parentSpanId || undefined,
            service,
            name: span.name,
            kind: kinds[span.kind ?? 0] ?? 'internal',
            start,
            duration: Math.max(0, nanosToMs(span.endTimeUnixNano) - start),
            failed: span.status?.code === 2,
            message: span.status?.message || undefined,
            attributes: readAttributes(span.attributes),
            links: span.links ?? []
          })
        }
      }
    }
  }
  return spans
}

/** Accepts JSON Lines from the Collector or one plain JSON object. */
export function parseOtlp(text: string): Span[] {
  const spans = readSpans(parseDocuments(text))
  if (spans.length === 0) {
    throw new Error('This file has no OTLP trace spans.')
  }
  return spans
}

function parseDocuments(text: string): OtlpTraces[] {
  try {
    return [JSON.parse(text) as OtlpTraces]
  } catch {
    return text
      .split('\n')
      .map((line, index) => ({ line: line.trim(), number: index + 1 }))
      .filter(({ line }) => line !== '')
      .map(({ line, number }) => {
        try {
          return JSON.parse(line) as OtlpTraces
        } catch {
          throw new Error(`Line ${number} is not valid JSON.`)
        }
      })
  }
}

function readAttributes(list: readonly OtlpAttribute[] = []): Attributes {
  const result: Record<string, string | number | boolean> = {}
  for (const { key, value } of list) {
    const read =
      value?.stringValue ??
      value?.boolValue ??
      value?.doubleValue ??
      (value?.intValue === undefined ? undefined : Number(value.intValue))
    if (read !== undefined) result[key] = read
  }
  return result
}

/** Nanosecond timestamps exceed Number's exact range, so split them first. */
function nanosToMs(value: string | number): number {
  const nanos = BigInt(value)
  return Number(nanos / 1_000_000n) + Number(nanos % 1_000_000n) / 1e6
}
