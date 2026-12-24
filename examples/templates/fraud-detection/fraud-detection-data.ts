import type { Account, AccountDetail } from './fraud-detection'

/** Invented sample data. Replace it with accounts from your own system. */
export const accounts: Account[] = [
  { id: 'a01', name: 'Nora Quill', risk: 92, openedAt: '2026-03-02' },
  { id: 'a02', name: 'Otto Fennick', risk: 81, openedAt: '2026-03-02' },
  { id: 'a03', name: 'Pia Larkspur', risk: 76, openedAt: '2026-03-03' },
  { id: 'a04', name: 'Rufus Pebble', risk: 58, openedAt: '2026-03-04' },
  { id: 'a05', name: 'Selma Thistle', risk: 64, openedAt: '2026-03-04' },
  { id: 'a06', name: 'Milo Wren', risk: 47, openedAt: '2025-11-19' },
  { id: 'a07', name: 'Vera Moss', risk: 71, openedAt: '2026-01-12' },
  { id: 'a08', name: 'Hugo Bramble', risk: 55, openedAt: '2026-01-15' },
  { id: 'a09', name: 'Tilda Frost', risk: 38, openedAt: '2025-08-30' },
  { id: 'a10', name: 'Casper Dune', risk: 29, openedAt: '2025-06-08' },
  { id: 'a11', name: 'Ivy Marlow', risk: 44, openedAt: '2026-02-20' },
  { id: 'a12', name: 'Jonas Reed', risk: 35, openedAt: '2025-12-01' },
  { id: 'a13', name: 'Freya Alder', risk: 23, openedAt: '2025-09-17' },
  { id: 'a14', name: 'Greta Maple', risk: 8, openedAt: '2021-05-06' },
  { id: 'a15', name: 'Emil Maple', risk: 6, openedAt: '2022-10-11' },
  { id: 'a16', name: 'Anton Birch', risk: 12, openedAt: '2023-02-14' },
  { id: 'a17', name: 'Lotte Heron', risk: 18, openedAt: '2024-07-22' },
  { id: 'a18', name: 'Bruno Vale', risk: 73, openedAt: '2026-02-27' },
  { id: 'a19', name: 'Dora Finch', risk: 15, openedAt: '2022-12-03' },
  { id: 'a20', name: 'Karl Tansy', risk: 9, openedAt: '2020-04-18' }
]

export const details: AccountDetail[] = [
  ...used('phone', '•••• 4821', 'a01', 'a02', 'a03'),
  ...used('device', '•••• 7F', 'a01', 'a03', 'a04', 'a05'),
  ...used('card', '•••• 0366', 'a02', 'a05'),
  ...used('address', '•• Harbor Row', 'a04', 'a06'),
  ...used('card', '•••• 7150', 'a07', 'a08'),
  ...used('address', '•• Mill Lane', 'a07', 'a09', 'a10'),
  ...used('phone', '•••• 9034', 'a11', 'a12', 'a13'),
  ...used('address', '•• Orchard Way', 'a14', 'a15'),
  // Details of one account are only shown in the text.
  ...used('card', '•••• 2297', 'a01'),
  ...used('address', '•• Quay Street', 'a03'),
  ...used('phone', '•••• 6612', 'a06'),
  ...used('phone', '•••• 1408', 'a14'),
  ...used('card', '•••• 5583', 'a16'),
  ...used('phone', '•••• 3879', 'a17'),
  ...used('device', '•••• 2C', 'a18'),
  ...used('address', '•• Fern Close', 'a19'),
  ...used('card', '•••• 8045', 'a20')
]

function used(
  kind: AccountDetail['kind'],
  label: string,
  ...accountIds: string[]
): AccountDetail[] {
  return accountIds.map((accountId) => ({
    accountId,
    kind,
    value: `sample-${label}`,
    label
  }))
}
