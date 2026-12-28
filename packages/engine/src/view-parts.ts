/**
 * A part of what people see that someone other than the engine keeps, such as
 * the values of a filter. The value is plain JSON and must not change in place.
 */
export interface ViewPart<Value = unknown> {
  read(): Value
  write(value: Value): void
}

const registry = new WeakMap<object, Map<string, ViewPart>>()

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
  const parts = registry.get(engine) ?? new Map<string, ViewPart>()
  registry.set(engine, parts)
  // A graph can have several legends.
  let free = name
  for (let count = 2; parts.has(free); count++) free = `${name} ${count}`
  parts.set(free, part as ViewPart)
  return () => {
    parts.delete(free)
  }
}

export const getViewParts = (engine: object): ReadonlyMap<string, ViewPart> =>
  registry.get(engine) ?? new Map<string, ViewPart>()
