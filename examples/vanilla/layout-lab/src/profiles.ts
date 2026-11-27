import type { LabMode, LabSettings } from './recipe.js'

export type LabProfileId =
  'custom' | 'stable' | 'directed' | 'neighborhood' | 'groups'

/** Control values a goal profile sets. Profiles never start a layout. */
export interface LabProfilePreset {
  readonly mode: LabMode
  readonly pinAnchor: boolean
  readonly region: LabSettings['region']
  readonly spacing: LabSettings['spacing']
  readonly axes: LabSettings['axes']
}

export interface LabProfile {
  readonly label: string
  readonly summary: string
  readonly requires: string
  readonly tradeOff: string
  readonly unsupported: string
  readonly preset?: LabProfilePreset
  readonly link?: { readonly href: string; readonly text: string }
}

export const labProfileIds: readonly LabProfileId[] = [
  'custom',
  'stable',
  'directed',
  'neighborhood',
  'groups'
]

export const labProfiles: Record<LabProfileId, LabProfile> = {
  custom: {
    label: 'Custom settings',
    summary:
      'The controls below are set by hand. Pick a goal to start from known settings.',
    requires: 'Nothing beyond the controls you set.',
    tradeOff: 'You choose every trade-off yourself.',
    unsupported: 'See Comparison settings and limits.'
  },
  stable: {
    label: 'Stable exploration',
    summary:
      'Keep everything the reader has already seen exactly where it is and place only new nodes.',
    requires:
      'Existing nodes have positions. New nodes are connected to at least one of them.',
    tradeOff:
      'New nodes can land farther from their neighbors than in a full relayout, because no existing node makes room.',
    unsupported:
      'Existing nodes are never moved to resolve crowding. If new cards cannot fit, the comparison reports a conflict.',
    preset: {
      mode: 'new',
      pinAnchor: true,
      region: 0,
      spacing: 145,
      axes: 'xy'
    }
  },
  directed: {
    label: 'Directed dependencies',
    summary:
      'Let the anchor’s existing neighbors move only vertically, so upstream and downstream rows stay readable.',
    requires:
      'Edges carry a direction and the anchor has positioned neighbors. Spacing is wider so rows separate.',
    tradeOff:
      'Horizontal order is frozen. Crossings that need a sideways move stay.',
    unsupported:
      'This lab does not compute ranks from edge direction. For layered dependency order use the hierarchical layout.',
    preset: {
      mode: 'local',
      pinAnchor: false,
      region: 0,
      spacing: 185,
      axes: 'y'
    },
    link: {
      href: '/vanilla/dependency-flow/',
      text: 'Open the dependency flow example'
    }
  },
  neighborhood: {
    label: 'Neighborhood',
    summary:
      'Hold the anchor and rearrange only its one-hop neighbors inside a 360 × 360 region around it.',
    requires:
      'A positioned anchor. A bounded region needs room for every released card.',
    tradeOff:
      'Distant nodes never move, so the neighborhood can stay crowded near the region edge.',
    unsupported:
      'A region that is too small is reported as a conflict. The lab does not grow the region or move other nodes to make room.',
    preset: {
      mode: 'local',
      pinAnchor: true,
      region: 180,
      spacing: 145,
      axes: 'xy'
    }
  },
  groups: {
    label: 'Groups',
    summary:
      'Keep related nodes inside a shared group frame while the rest of the graph stays put.',
    requires: 'Group membership in the source data.',
    tradeOff:
      'Group frames need extra padding, so groups take more space than loose nodes.',
    unsupported:
      'This fixture has no group membership, so the lab cannot compare group layouts. The settings below are left unchanged.',
    link: {
      href: '/vanilla/local-groups/',
      text: 'Open the local groups example'
    }
  }
}

/** The profile whose preset matches the current controls, else custom. */
export function matchLabProfile(
  current: LabProfilePreset,
  selected: LabProfileId
): LabProfileId {
  const matches = (id: LabProfileId) => {
    const preset = labProfiles[id].preset
    return (
      !!preset &&
      preset.mode === current.mode &&
      preset.pinAnchor === current.pinAnchor &&
      preset.region === current.region &&
      preset.spacing === current.spacing &&
      preset.axes === current.axes
    )
  }
  if (matches(selected)) return selected
  return labProfileIds.find(matches) ?? 'custom'
}
