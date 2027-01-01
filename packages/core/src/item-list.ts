import { isKeyBefore } from './ids.js'
import { NumberedKeys } from './numbered-keys.js'
import type { InternalGraphId } from './types.js'

interface ListedItem {
  readonly key: InternalGraphId
  readonly index: number
}

/** What `changedPlaces` knows of an array. It keeps no other array alive. */
interface Edition {
  readonly id: object
  /** The array before this one, and the places where they differ. */
  readonly before?: object | undefined
  readonly places?: readonly number[]
}

/** With more changes than this, readers compare the whole list. */
const MAX_REPLACED = 1_000
const editions = new WeakMap<object, Edition>()

/**
 * The places of all items that differ between two arrays of the same list, if
 * nothing else happened between them than that items were replaced.
 */
export function changedPlaces(
  before: readonly unknown[],
  after: readonly unknown[]
): readonly number[] | undefined {
  const known = editions.get(after)
  return known?.before && known.before === editions.get(before)?.id
    ? known.places
    : undefined
}

/**
 * The nodes or edges of one graph in order. Changes to single items cost the
 * same in a small and a large graph: they edit a private array. A reader gets
 * that array itself, and the next change copies it. Removed items leave a hole until
 * then, so the items behind it get their new `index` once for all removals.
 */
export abstract class ItemList<Item extends ListedItem> {
  /** Every item sits at its own `index`. */
  private slots: (Item | undefined)[]
  /** All items by key, once `numbered` and `ordered` are of no help. */
  private records: Map<InternalGraphId, Item> | undefined
  /** The places of the first items, until one of them is removed. */
  private numbered: NumberedKeys | undefined
  /** The items that came after those. */
  private readonly later = new Map<InternalGraphId, Item>()
  /** The same array as `slots` until something changes. */
  private published: readonly Item[] | undefined
  /** The last array that readers got, and what was replaced since. */
  private last: object | undefined
  private readonly replaced = new Set<number>()
  private firstHole = Infinity
  private count: number

  /**
   * Takes over `items` and `records`. Missing records are built on demand, or
   * not at all while the keys are `ordered`, see `isKeyBefore`.
   */
  constructor(
    items: Item[] = [],
    records?: Map<InternalGraphId, Item> | NumberedKeys,
    private ordered = false
  ) {
    if (records instanceof NumberedKeys) this.numbered = records
    else this.records = records
    this.slots = items
    this.count = items.length
  }

  /** A frozen copy of an item with another `index`. */
  abstract renumber(item: Item, index: number): Item

  get size(): number {
    return this.count
  }

  /** The `index` that an appended item has to have. */
  get nextIndex(): number {
    return this.slots.length
  }

  has(key: InternalGraphId): boolean {
    return this.lookUp(key) !== undefined
  }

  /** An item as readers see it. */
  get(key: InternalGraphId): Item | undefined {
    this.closeHoles()
    return this.lookUp(key)
  }

  /** An item whose `index` may still count removed items in front of it. */
  find(key: InternalGraphId): Item | undefined {
    return this.lookUp(key)
  }

  /** All items as a frozen array that later changes leave alone. */
  read(): readonly Item[] {
    this.closeHoles()
    if (!this.published) {
      this.published = Object.freeze(this.slots as Item[])
      const edition: Edition = {
        id: {},
        before: this.last,
        places: [...this.replaced]
      }
      editions.set(this.published, edition)
      this.last = edition.id
      this.replaced.clear()
    }
    return this.published
  }

  /** Replaces the item with the same key and `index`. */
  replace(item: Item): void {
    this.edit()
    this.slots[item.index] = item
    if (this.last && this.replaced.add(item.index).size > MAX_REPLACED)
      this.last = undefined
    this.records?.set(item.key, item)
    if (this.later.has(item.key)) this.later.set(item.key, item)
  }

  append(item: Item): void {
    this.edit()
    if (this.ordered) {
      const last = this.slots[this.slots.length - 1]
      this.ordered = last === undefined || isKeyBefore(last.key, item.key)
    }
    this.slots.push(item)
    this.records?.set(item.key, item)
    if (this.numbered) this.later.set(item.key, item)
    this.count += 1
    this.last = undefined
  }

  remove(item: Item): void {
    this.byKey()
    this.edit()
    this.ordered = false
    this.slots[item.index] = undefined
    this.records?.delete(item.key)
    this.firstHole = Math.min(this.firstHole, item.index)
    this.count -= 1
    this.last = undefined
  }

  /** Readers keep their array, and changes go to a copy. */
  private edit(): void {
    if (!this.published) return
    this.slots = [...this.published]
    this.published = undefined
  }

  /** Gives all items behind a removed one their new `index`. */
  closeHoles(): void {
    if (this.firstHole === Infinity) return
    let next = this.firstHole
    for (let slot = next + 1; slot < this.slots.length; slot += 1) {
      const item = this.slots[slot]
      if (item === undefined) continue
      const moved = this.renumber(item, next)
      this.slots[next] = moved
      this.records?.set(moved.key, moved)
      next += 1
    }
    this.slots.length = next
    this.firstHole = Infinity
  }

  private lookUp(key: InternalGraphId): Item | undefined {
    if (this.numbered) {
      const place = this.numbered.find(key)
      return place < 0 ? this.later.get(key) : this.slots[place]
    }
    if (!this.ordered) return this.byKey().get(key)
    const { slots } = this
    let low = 0
    let high = slots.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (isKeyBefore(slots[middle]!.key, key)) low = middle + 1
      else high = middle
    }
    const found = slots[low]
    return found?.key === key ? found : undefined
  }

  /** Makes finding items faster, at the cost of a map. */
  prepareLookups(): void {
    this.byKey()
    this.ordered = false
  }

  private byKey(): Map<InternalGraphId, Item> {
    if (this.records === undefined) {
      this.records = new Map()
      for (const item of this.slots)
        if (item !== undefined) this.records.set(item.key, item)
      this.numbered = undefined
      this.later.clear()
    }
    return this.records
  }
}

/**
 * Changes to a list that a batch collects before it applies them all at once,
 * or none of them.
 */
export class ItemDraft<Item extends ListedItem> {
  private readonly removed = new Set<InternalGraphId>()
  private readonly changed = new Map<InternalGraphId, Item>()
  private readonly added = new Map<InternalGraphId, Item>()

  constructor(private readonly list: ItemList<Item>) {}

  get(key: InternalGraphId): Item | undefined {
    if (this.added.size > 0 || this.removed.size > 0) {
      const added = this.added.get(key)
      if (added !== undefined || this.removed.has(key)) return added
    }
    return this.changed.get(key) ?? this.list.find(key)
  }

  has(key: InternalGraphId): boolean {
    return this.get(key) !== undefined
  }

  /** An item that is added again after its removal moves to the end. */
  add(item: Item): void {
    this.added.set(item.key, item)
  }

  replace(item: Item): void {
    const isNew = this.added.size > 0 && this.added.has(item.key)
    ;(isNew ? this.added : this.changed).set(item.key, item)
  }

  remove(key: InternalGraphId): void {
    if (this.added.delete(key)) return
    this.changed.delete(key)
    this.removed.add(key)
  }

  /** Applies all changes and calls back for each one, in this order. */
  apply(on: {
    removed?(items: readonly Item[]): void
    replaced?(before: Item, after: Item): void
    added?(item: Item): void
  }): void {
    const { list } = this
    if (this.removed.size > 0) {
      const items = [...this.removed].map((key) => list.find(key)!)
      for (const item of items) list.remove(item)
      on.removed?.(items)
    }
    for (const item of this.changed.values()) {
      const before = list.find(item.key)!
      list.replace(item)
      on.replaced?.(before, item)
    }
    for (const item of this.added.values()) {
      const index = list.nextIndex
      const placed = item.index === index ? item : list.renumber(item, index)
      list.append(placed)
      on.added?.(placed)
    }
  }
}
