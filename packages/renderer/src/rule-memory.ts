import { copyPlain, isSamePlain, printPlain } from './print-plain.js'

type Item = { readonly key: string }

/** What one rule said about an item. */
interface Answer<A> {
  /** The same for equal answers. Null for one that is not made of plain data. */
  readonly print: string | null
  /** A private copy, because an app can change the object that it returned. */
  readonly said: unknown
  readonly value: A
}

/** What all rules said about an item. Items with equal answers share it. */
interface Answers<A> {
  readonly print: string | null
  /** By rule. Undefined for a rule that says nothing about the item. */
  readonly byRule: readonly (Answer<A> | undefined)[]
  readonly merged: A | undefined
  /** The last evaluation that used it. */
  usedIn?: object
}

export interface RuleResults<A> {
  readonly byKey: ReadonlyMap<string, A>
  /** The same in the order of the items. */
  readonly list: readonly (A | undefined)[]
  /** The list before, if items were only appended to it. */
  readonly grownFrom?: readonly (A | undefined)[] | undefined
  readonly memory?: RuleMemory<A>
}

interface RuleMemory<A> {
  readonly rules: readonly unknown[]
  readonly items: readonly Item[]
  readonly answers: readonly Answers<A>[]
  /** Only what these items use, so old answers do not pile up. */
  readonly byPrint: ReadonlyMap<string, Answers<A>>
}

export interface RuleTools<I, R, A> {
  /** What the rule says about the item, or nothing. */
  ask(rule: R, item: I): unknown
  /** Checks an answer. */
  check(rule: R, item: I, answer: unknown): A
  merge(values: readonly A[]): A
}

/** Its answer can never be recognized, so it is checked each time. */
const UNKNOWN = Symbol('unknown')

/**
 * Asks all rules about all items. After a change to the graph, they nearly
 * always say the same as before. Then nothing is checked and merged again, and
 * the maps for the items before stay in use.
 */
export function askRules<I extends Item, R, A>(
  items: readonly I[],
  rules: readonly R[],
  { ask, check, merge }: RuleTools<I, R, A>,
  previous: RuleResults<A> | undefined
): RuleResults<A> {
  const before = previous?.memory?.rules === rules ? previous.memory : undefined
  const knownPrints = new Map<string, Answer<A>>()
  let isKnownFilled = false
  /** Answers of the last time and of this one, by what they say. */
  const knownAnswer = (print: string) => {
    if (!isKnownFilled) {
      isKnownFilled = true
      for (const { byRule } of before?.byPrint.values() ?? [])
        for (const answer of byRule)
          if (answer?.print) knownPrints.set(answer.print, answer)
    }
    return knownPrints.get(print)
  }
  const added = new Map<string, Answers<A>>()
  const used = new Set<Answers<A>>()
  const answers = new Array<Answers<A>>(items.length)
  const evaluation = {}
  // Items up to here have the same key and the same answers as before.
  let same = 0
  // Items before that are gone since then.
  let gone = 0
  for (let place = 0; place < items.length; place++) {
    const item = items[place]
    const known = before?.items[place + gone]
    const isSameItem =
      known !== undefined && (known === item || known.key === item.key)
    if (before && !isSameItem)
      gone += countGone(before.items, place + gone, item.key)
    const old = before?.answers[place + gone]
    let found = old
    let byRule: (Answer<A> | undefined)[] | undefined
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index]
      const said = ask(rule, item) ?? undefined
      if (!byRule) {
        const expected = old?.byRule[index]?.said
        // The same object comes only from a rule that is no function.
        if (old && (said === expected || isSamePlain(said, expected))) continue
        byRule = old ? old.byRule.slice(0, index) : []
        found = undefined
      }
      if (said === undefined) {
        byRule.push(undefined)
        continue
      }
      const print = printPlain(said)
      let answer = print === null ? undefined : knownAnswer(print)
      if (!answer) {
        const value = check(rule, item, said)
        answer = {
          print,
          said:
            print === null ? UNKNOWN : value === said ? said : copyPlain(said),
          value
        }
        if (print !== null) knownPrints.set(print, answer)
      }
      byRule.push(answer)
    }
    if (!found) {
      byRule ??= []
      const print = printAnswers(byRule)
      found =
        print === null
          ? undefined
          : (before?.byPrint.get(print) ?? added.get(print))
      if (!found) {
        const values = byRule.flatMap((answer) =>
          answer ? [answer.value] : []
        )
        found = {
          print,
          byRule,
          merged: values.length > 0 ? merge(values) : undefined
        }
        if (print !== null) added.set(print, found)
      }
    }
    answers[place] = found
    if (found.usedIn !== evaluation) {
      found.usedIn = evaluation
      used.add(found)
    }
    if (same === place && gone === 0 && found === old && isSameItem) same++
  }

  const isGrown = before !== undefined && same === before.items.length
  const byKey = isGrown
    ? (previous!.byKey as Map<string, A>)
    : new Map<string, A>()
  // Older results can share the map. They never ask for the items behind theirs.
  for (let place = isGrown ? same : 0; place < items.length; place++) {
    const { merged } = answers[place]
    if (merged !== undefined) byKey.set(items[place].key, merged)
  }
  const isEqual = isGrown && same === items.length
  return {
    byKey,
    list: isEqual ? previous!.list : answers.map(({ merged }) => merged),
    grownFrom: isGrown && !isEqual ? previous!.list : undefined,
    memory: {
      rules,
      items,
      answers,
      byPrint:
        added.size === 0 && before?.byPrint.size === used.size
          ? before.byPrint
          : new Map(
              Array.from(used, (one) => [one.print, one] as const).filter(
                (entry): entry is [string, Answers<A>] => entry[0] !== null
              )
            )
    }
  }
}

/** A longer gap only costs time. */
const MAX_GAP = 32

/** How many items to skip until this key comes. None if it is not close. */
function countGone(items: readonly Item[], from: number, key: string): number {
  for (let gap = 0; gap <= MAX_GAP && from + gap < items.length; gap++)
    if (items[from + gap].key === key) return gap
  return 0
}

function printAnswers(
  byRule: readonly (Answer<unknown> | undefined)[]
): string | null {
  let text = ''
  for (const answer of byRule) {
    if (answer?.print === null) return null
    text += answer ? `|${answer.print}` : '|'
  }
  return text
}
