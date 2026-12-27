/** Room around the nodes of a group that belongs to its box. */
export interface GraphGroupBoxPadding {
  /** Defaults to 16. */
  readonly padding?: number
  /** Extra room for every level of open groups inside. Defaults to 0. */
  readonly nestedPadding?: number
}

export const DEFAULT_GROUP_BOX_PADDING: Required<GraphGroupBoxPadding> =
  Object.freeze({ padding: 16, nestedPadding: 0 })

export function readGroupBoxPadding({
  padding = DEFAULT_GROUP_BOX_PADDING.padding,
  nestedPadding = DEFAULT_GROUP_BOX_PADDING.nestedPadding
}: GraphGroupBoxPadding): Required<GraphGroupBoxPadding> {
  if (
    ![padding, nestedPadding].every((value) => value >= 0 && value < Infinity)
  )
    throw new Error('Group padding must be finite and nonnegative.')
  return Object.freeze({ padding, nestedPadding })
}
