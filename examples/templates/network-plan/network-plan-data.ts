import type { Device, Link, Site } from './network-plan'

/** Sample data. Replace it with devices from your inventory or monitoring. */
export const devices: Device[] = [
  { id: 'internet', name: 'Internet', kind: 'internet', status: 'up' },
  {
    id: 'hq-firewall',
    name: 'Office firewall',
    kind: 'firewall',
    siteId: 'office',
    status: 'up'
  },
  {
    id: 'hq-core',
    name: 'Core switch',
    kind: 'switch',
    siteId: 'office',
    status: 'up'
  },
  {
    id: 'hq-files',
    name: 'File server',
    kind: 'server',
    siteId: 'office',
    status: 'up'
  },
  {
    id: 'hq-floor',
    name: 'Desk switch',
    kind: 'switch',
    siteId: 'office',
    status: 'up'
  },
  {
    id: 'hq-wifi',
    name: 'Office Wi-Fi',
    kind: 'wifi',
    siteId: 'office',
    status: 'up'
  },
  {
    id: 'dc-firewall',
    name: 'Data firewall',
    kind: 'firewall',
    siteId: 'data',
    status: 'up'
  },
  {
    id: 'dc-switch',
    name: 'Data switch',
    kind: 'switch',
    siteId: 'data',
    status: 'up'
  },
  {
    id: 'dc-web',
    name: 'Web shop',
    kind: 'server',
    siteId: 'data',
    status: 'up'
  },
  {
    id: 'dc-database',
    name: 'Orders database',
    kind: 'server',
    siteId: 'data',
    status: 'up'
  },
  {
    id: 'dc-backup',
    name: 'Backup storage',
    kind: 'storage',
    siteId: 'data',
    status: 'warning'
  },
  {
    id: 'wh-router',
    name: 'Warehouse router',
    kind: 'router',
    siteId: 'warehouse',
    status: 'up'
  },
  {
    id: 'wh-switch',
    name: 'Hall switch',
    kind: 'switch',
    siteId: 'warehouse',
    status: 'up'
  },
  {
    id: 'wh-wifi',
    name: 'Hall Wi-Fi',
    kind: 'wifi',
    siteId: 'warehouse',
    status: 'up'
  },
  {
    id: 'wh-dock',
    name: 'Dock Wi-Fi',
    kind: 'wifi',
    siteId: 'warehouse',
    status: 'down'
  }
]

export const sites: Site[] = [
  { id: 'office', name: 'Head office' },
  { id: 'data', name: 'Data center' },
  { id: 'warehouse', name: 'Warehouse' }
]

/** Capacity and load in Mbit/s. */
export const links: Link[] = [
  {
    id: 'internet-hq-firewall',
    from: 'internet',
    to: 'hq-firewall',
    capacity: 1000,
    load: 420
  },
  {
    id: 'internet-dc-firewall',
    from: 'internet',
    to: 'dc-firewall',
    capacity: 10000,
    load: 3100
  },
  {
    id: 'internet-wh-router',
    from: 'internet',
    to: 'wh-router',
    capacity: 100,
    load: 94
  },
  {
    id: 'hq-firewall-hq-core',
    from: 'hq-firewall',
    to: 'hq-core',
    capacity: 1000,
    load: 410
  },
  {
    id: 'hq-core-dc-switch',
    from: 'hq-core',
    to: 'dc-switch',
    capacity: 1000,
    load: 180
  },
  {
    id: 'hq-core-hq-files',
    from: 'hq-core',
    to: 'hq-files',
    capacity: 1000,
    load: 760
  },
  {
    id: 'hq-core-hq-floor',
    from: 'hq-core',
    to: 'hq-floor',
    capacity: 1000,
    load: 240
  },
  {
    id: 'hq-core-hq-wifi',
    from: 'hq-core',
    to: 'hq-wifi',
    capacity: 1000,
    load: 130
  },
  {
    id: 'dc-firewall-dc-switch',
    from: 'dc-firewall',
    to: 'dc-switch',
    capacity: 10000,
    load: 3000
  },
  {
    id: 'dc-switch-dc-web',
    from: 'dc-switch',
    to: 'dc-web',
    capacity: 10000,
    load: 2600
  },
  {
    id: 'dc-switch-dc-database',
    from: 'dc-switch',
    to: 'dc-database',
    capacity: 10000,
    load: 1400
  },
  {
    id: 'dc-switch-dc-backup',
    from: 'dc-switch',
    to: 'dc-backup',
    capacity: 1000,
    load: 520
  },
  {
    id: 'wh-router-wh-switch',
    from: 'wh-router',
    to: 'wh-switch',
    capacity: 1000,
    load: 90
  },
  {
    id: 'wh-switch-wh-wifi',
    from: 'wh-switch',
    to: 'wh-wifi',
    capacity: 1000,
    load: 60
  },
  {
    id: 'wh-switch-wh-dock',
    from: 'wh-switch',
    to: 'wh-dock',
    capacity: 1000,
    load: 0
  }
]
