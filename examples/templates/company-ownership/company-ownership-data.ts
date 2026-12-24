import type { Owner, Share } from './company-ownership'

/** Sample data, all invented. Replace it with records from your own system. */
export const owners: Owner[] = [
  { id: 'lena', name: 'Lena Vogt', kind: 'person' },
  { id: 'omar', name: 'Omar Reyes', kind: 'person' },
  { id: 'mira', name: 'Mira Solberg', kind: 'person' },
  { id: 'theo', name: 'Theo Brandt', kind: 'person' },
  { id: 'vogt', name: 'Vogt Holding', kind: 'company', country: 'Austria' },
  {
    id: 'northlight',
    name: 'Northlight Capital',
    kind: 'company',
    country: 'Ireland'
  },
  { id: 'cedar', name: 'Cedar Invest', kind: 'company', country: 'Norway' },
  { id: 'harbor', name: 'Harbor Group', kind: 'company', country: 'Germany' },
  { id: 'quay', name: 'Quay Partners', kind: 'company', country: 'Denmark' },
  { id: 'fernway', name: 'Fernway Foods', kind: 'company', country: 'Germany' }
]

/** Harbor Group adds up to 90 %. The rest is shown as other shareholders. */
export const shares: Share[] = [
  { ownerId: 'lena', companyId: 'vogt', percent: 100 },
  { ownerId: 'lena', companyId: 'fernway', percent: 8 },
  { ownerId: 'omar', companyId: 'northlight', percent: 75 },
  { ownerId: 'mira', companyId: 'northlight', percent: 25 },
  { ownerId: 'mira', companyId: 'cedar', percent: 100 },
  { ownerId: 'vogt', companyId: 'harbor', percent: 60 },
  { ownerId: 'northlight', companyId: 'harbor', percent: 30 },
  { ownerId: 'northlight', companyId: 'quay', percent: 70 },
  { ownerId: 'cedar', companyId: 'quay', percent: 30 },
  { ownerId: 'harbor', companyId: 'fernway', percent: 55 },
  { ownerId: 'quay', companyId: 'fernway', percent: 26 },
  { ownerId: 'theo', companyId: 'fernway', percent: 11 }
]
