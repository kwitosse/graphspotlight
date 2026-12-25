import type { NodeStyleInput } from '@graphspotlight/renderer'
import type { Kind } from './case'

export interface KindStyle {
  one: string
  many: string
  shape: NonNullable<NodeStyleInput['shape']>
  color: { light: string; dark: string }
  /** Outline icon in a 24 by 24 box. */
  icon: string
}

/** What identifies a person shares one color. The icons tell them apart. */
const identity = { light: '#7a3fc4', dark: '#9b6fe0' }
export const FLAGGED = { light: '#d1293d', dark: '#e0465a' }

export const KINDS: Readonly<Record<Kind, KindStyle>> = {
  account: {
    one: 'Account',
    many: 'Accounts',
    shape: 'circle',
    color: { light: '#2a6fdb', dark: '#4382e8' },
    icon: 'M12 4.500a3.750 3.750 0 1 0 0 7.500a3.750 3.750 0 1 0 0 -7.500M5 20c0-4 3-6 7-6s7 2 7 6'
  },
  business: {
    one: 'Business',
    many: 'Businesses',
    shape: 'rounded-rect',
    color: { light: '#5b6780', dark: '#6d7b97' },
    icon: 'M4 10l1.500-5h13L20 10M5 10v10h14V10M4 10h16M10 20v-5h4v5'
  },
  payout: {
    one: 'Way out of the bank',
    many: 'Ways out of the bank',
    shape: 'rounded-rect',
    color: { light: '#a85400', dark: '#b8651a' },
    icon: 'M13 5h6v14h-6M4 12h11M11 8l4 4-4 4'
  },
  device: {
    one: 'Device',
    many: 'Devices',
    shape: 'rounded-rect',
    color: identity,
    icon: 'M5 5h14v10H5zM3 19h18'
  },
  phone: {
    one: 'Phone number',
    many: 'Phone numbers',
    shape: 'rounded-rect',
    color: identity,
    icon: 'M8 3h8v18H8zM11.500 18h1'
  },
  address: {
    one: 'Address',
    many: 'Addresses',
    shape: 'rounded-rect',
    color: identity,
    icon: 'M4 11l8-7 8 7M6 10v10h12V10'
  }
}

export function KindIcon({ kind, flagged }: { kind: Kind; flagged?: boolean }) {
  const { shape, icon } = KINDS[kind]
  return (
    <span
      className="kind-icon"
      data-kind={kind}
      data-shape={shape}
      data-flagged={flagged || undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} />
      </svg>
    </span>
  )
}
