/**
 * A part of what people see that someone other than the engine keeps, such as
 * the values of a filter. The value is plain JSON and must not change in place.
 */
export interface ViewPart<Value = unknown> {
  read(): Value
  write(value: Value): void
}

interface KnownPart extends ViewPart {
  /** The value when it appeared. The graph need not draw a frame for that. */
  readonly first: unknown
}

const registry = new WeakMap<object, Map<string, KnownPart>>()

/**
 * Whoever keeps a part of the view registers it here, so that a control can
 * open a group and the history can step back. Returns the cleanup.
 *
 * @internal
 */
export function setViewPart<Value>(
  engine: object,
  name: string,
  part: ViewPart<Value>
): () => void {
  const parts = registry.get(engine) ?? new Map<string, KnownPart>()
  registry.set(engine, parts)
  // A graph can have several legends.
  let free = name
  for (let count = 2; parts.has(free); count++) free = `${name} ${count}`
  parts.set(free, { ...(part as ViewPart), first: part.read() })
  return () => {
    parts.delete(free)
  }
}

export const getViewParts = (engine: object): ReadonlyMap<string, KnownPart> =>
  registry.get(engine) ?? new Map<string, KnownPart>()
