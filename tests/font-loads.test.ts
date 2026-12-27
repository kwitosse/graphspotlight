import { describe, expect, it, vi } from 'vitest'
import { observeFontLoads } from '@graphspotlight/renderer/internal'

function face(family: string) {
  let load = () => {}
  let fail = () => {}
  const loaded = new Promise<void>((resolve, reject) => {
    load = resolve
    fail = () => reject(new Error('no font'))
  })
  loaded.catch(() => {})
  return { family, status: 'unloaded', loaded, load, fail }
}

function page(...faces: ReturnType<typeof face>[]) {
  const list = new Set(faces)
  const fonts = Object.assign(new EventTarget(), {
    ready: Promise.resolve(),
    forEach: list.forEach.bind(list)
  })
  const document = Object.assign(new EventTarget(), { fonts })
  return { list, fonts, document: document as unknown as Document }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

describe('web fonts that arrive late', () => {
  it('reports a font in a browser that never sends loadingdone', async () => {
    const late = face('Late')
    const broken = face('Broken')
    const { document } = page(late, broken)
    const heard: boolean[][] = []
    const stop = observeFontLoads(document, (names) =>
      heard.push([names('"Late", serif'), names('Other')])
    )
    broken.fail()
    await settle()
    expect(heard).toEqual([])
    late.load()
    await settle()
    expect(heard).toEqual([[true, false]])
    stop()
  })

  it('reports a font once when the browser sends the event too', async () => {
    const late = face('Late')
    const { document, fonts } = page(late)
    const onLoad = vi.fn()
    const stop = observeFontLoads(document, onLoad)
    late.load()
    fonts.dispatchEvent(
      Object.assign(new Event('loadingdone'), { fontfaces: [late] })
    )
    await settle()
    expect(onLoad).toHaveBeenCalledOnce()
    stop()
  })

  it('finds the fonts of a style sheet that loads later', async () => {
    const { document, list } = page()
    const onLoad = vi.fn()
    const stop = observeFontLoads(document, onLoad)
    const late = face('Late')
    list.add(late)
    const loaded = new Event('load')
    Object.defineProperty(loaded, 'target', { value: { localName: 'link' } })
    document.dispatchEvent(loaded)
    late.load()
    await settle()
    expect(onLoad).toHaveBeenCalledOnce()
    stop()
  })

  it('tells every graph on the page until it is removed', async () => {
    const late = face('Late')
    const { document } = page(late)
    const removed = vi.fn()
    const kept = vi.fn()
    const stopRemoved = observeFontLoads(document, removed)
    const stopKept = observeFontLoads(document, kept)
    stopRemoved()
    stopRemoved()
    late.load()
    await settle()
    expect(removed).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledOnce()
    stopKept()
  })
})
