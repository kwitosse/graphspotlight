import { describe, expect, it, vi } from 'vitest'
import { askRules } from '../packages/renderer/src/rule-memory.js'
import {
  copyPlain,
  isSamePlain,
  printPlain
} from '../packages/renderer/src/print-plain.js'
import type { RuleResults } from '@graphspotlight/renderer/internal'

interface Item {
  readonly key: string
  readonly load: number
}
type Answer = Readonly<Record<string, unknown>>
type Rule = (item: Item) => unknown

const tools = {
  ask: (rule: Rule, item: Item) => rule(item),
  check: (_: Rule, item: Item, answer: unknown): Answer => {
    if (typeof answer !== 'object') throw new Error(`wrong for ${item.key}`)
    return { ...answer }
  },
  merge: (values: readonly Answer[]): Answer => Object.assign({}, ...values)
}

/** The same without any memory. */
function askAll(items: readonly Item[], rules: readonly Rule[]) {
  return items.map((item) => {
    const said = rules.flatMap((rule) => rule(item) ?? [])
    return said.length > 0 ? (Object.assign({}, ...said) as Answer) : undefined
  })
}

describe('askRules', () => {
  it('says the same as asking without a memory', () => {
    let state = 5
    const below = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return Math.floor((state / 2 ** 32) * limit)
    }
    // An app can use one object for all answers.
    const shared: Record<string, unknown> = {}
    const rules: Rule[] = [
      ({ load }) =>
        load > 3 ? { fill: 'red', halo: { width: load } } : undefined,
      ({ load }) => {
        shared.size = load % 4
        return shared
      },
      ({ load }) => (load === 6 ? { draw: tools.ask } : null)
    ]
    let items: Item[] = Array.from({ length: 40 }, (_, i) => ({
      key: `i${i}`,
      load: below(8)
    }))
    let results: RuleResults<Answer> | undefined
    for (let step = 0; step < 200; step++) {
      const before = results
      results = askRules(items, rules, tools, before)
      const expected = askAll(items, rules)
      expect(results.list).toEqual(expected)
      items.forEach(({ key }, place) =>
        expect(results!.byKey.get(key)).toEqual(expected[place])
      )
      if (results.grownFrom)
        expect(results.list.slice(0, results.grownFrom.length)).toEqual(
          results.grownFrom
        )
      items = [...items]
      const kind = below(4)
      const place = below(items.length)
      if (kind === 0) items.push({ key: `s${step}`, load: below(8) })
      if (kind === 1) items[place] = { ...items[place], load: below(8) }
      if (kind === 2) items.splice(place, 1)
    }
  })

  it('asks about every item, but checks an answer only once', () => {
    const rule = vi.fn(({ load }: Item) => ({ size: load }))
    const check = vi.fn(tools.check)
    const items = [1, 2, 1, 2].map((load, i) => ({ key: `${i}`, load }))
    const rules = [rule]
    const first = askRules(items, rules, { ...tools, check }, undefined)
    expect(check).toHaveBeenCalledTimes(2)
    const more = [...items, { key: 'new', load: 2 }]
    const second = askRules(more, rules, { ...tools, check }, first)
    expect(rule).toHaveBeenCalledTimes(9)
    expect(check).toHaveBeenCalledTimes(2)
    expect(second.grownFrom).toBe(first.list)
    expect(askRules(more, rules, { ...tools, check }, second).list).toBe(
      second.list
    )
  })
})

describe('plain values', () => {
  it('are the same exactly if they print the same', () => {
    const values = [
      undefined,
      0,
      1,
      '1',
      true,
      [],
      {},
      [1],
      [1, 2],
      { a: 1 },
      { a: undefined },
      { b: undefined },
      { a: 1, b: { c: [1, 'x'] } },
      { a: 1, b: { c: [1, 'y'] } },
      { 0: 1 }
    ]
    for (const value of values)
      for (const other of values)
        expect(isSamePlain(value, copyPlain(other))).toBe(
          printPlain(value) === printPlain(other)
        )
    class Own {
      a = 1
    }
    expect(isSamePlain(new Own(), { a: 1 })).toBe(false)
  })
})
