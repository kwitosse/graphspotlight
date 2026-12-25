// jsdom and happy-dom have no canvas. This context accepts every call and
// draws nothing.
const context = new Proxy<Record<PropertyKey, unknown>>(
  { measureText: (text: string) => ({ width: text.length * 7 }) },
  { get: (values, name) => values[name as string] ?? (() => undefined) }
)

HTMLCanvasElement.prototype.getContext = (() =>
  context) as unknown as HTMLCanvasElement['getContext']
