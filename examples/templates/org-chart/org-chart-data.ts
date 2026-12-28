import type { Person } from './org-chart'

/** Draws a small portrait. In your data, `photo` is the address of a picture. */
const face = (skin: string, hair: string, shirt: string, long = false) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 80 80">` +
      `<rect width="80" height="80" fill="#dfe6f5"/>` +
      `<path d="M${long ? '20 60V34a20 20 0 0 1 40 0v26z' : '23 40V34a17 17 0 0 1 34 0v6z'}" fill="${hair}"/>` +
      `<path d="M10 84a30 24 0 0 1 60 0z" fill="${shirt}"/>` +
      `<rect x="34" y="46" width="12" height="16" rx="6" fill="${skin}"/>` +
      `<circle cx="40" cy="38" r="15" fill="${skin}"/>` +
      `<path d="M25 36a15 16 0 0 1 30 0q-12 1-17-8q-4 7-13 8z" fill="${hair}"/>` +
      `<g fill="#33272a"><circle cx="34.5" cy="39" r="1.6"/><circle cx="45.5" cy="39" r="1.6"/></g>` +
      `<path d="M35 45q5 4 10 0" fill="none" stroke="#33272a" stroke-width="1.6" stroke-linecap="round"/></svg>`
  )

/** Sample data. Replace it with people from your HR system or database. */
export const people: Person[] = [
  {
    id: 'ines',
    name: 'Ines Moreau',
    photo: face('#f2c6a0', '#5b3423', '#4a5fd9', true),
    role: 'Chief executive',
    team: 'Management'
  },
  {
    id: 'clara',
    name: 'Clara Vidal',
    role: 'Executive assistant',
    team: 'Management',
    managerId: 'ines',
    assistant: true
  },
  {
    id: 'henrik',
    name: 'Henrik Olsen',
    role: 'Chief of staff',
    team: 'Management',
    managerId: 'ines',
    assistant: true
  },
  {
    id: 'tariq',
    name: 'Tariq Aziz',
    photo: face('#c98f66', '#1d1512', '#0f8573'),
    role: 'Head of engineering',
    team: 'Engineering',
    managerId: 'ines'
  },
  {
    id: 'hanna',
    name: 'Hanna Berg',
    photo: face('#ffd9bd', '#d9a441', '#b5620a', true),
    role: 'Head of design',
    team: 'Design',
    managerId: 'ines'
  },
  {
    id: 'luis',
    name: 'Luis Ortega',
    photo: face('#e0a97e', '#2a1a14', '#a03fa8'),
    role: 'Head of sales',
    team: 'Sales',
    managerId: 'ines'
  },
  {
    id: 'mei',
    name: 'Mei Tanaka',
    photo: face('#f0c9a4', '#17181c', '#0f8573', true),
    role: 'Platform lead',
    team: 'Engineering',
    managerId: 'tariq'
  },
  {
    id: 'jakub',
    name: 'Jakub Nowak',
    photo: face('#ffdcc4', '#b2502b', '#0f8573'),
    role: 'Mobile lead',
    team: 'Engineering',
    managerId: 'tariq'
  },
  {
    id: 'amara',
    name: 'Amara Okafor',
    photo: face('#6f4429', '#1d1512', '#b5620a', true),
    role: 'Product designer',
    team: 'Design',
    managerId: 'hanna'
  },
  {
    id: 'felix',
    name: 'Felix Brandt',
    role: 'Design researcher',
    team: 'Design',
    managerId: 'hanna'
  },
  {
    id: 'sara',
    name: 'Sara Lindqvist',
    role: 'Key accounts',
    team: 'Sales',
    managerId: 'luis'
  },
  {
    id: 'dev',
    name: 'Dev Patel',
    photo: face('#a8703f', '#1f1a1a', '#a03fa8'),
    role: 'Partner sales',
    team: 'Sales',
    managerId: 'luis'
  },
  {
    id: 'chloe',
    name: 'Chloe Martin',
    role: 'Site reliability',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'ravi',
    name: 'Ravi Menon',
    role: 'Backend engineer',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'yara',
    name: 'Yara Costa',
    role: 'Security engineer',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'ben',
    name: 'Ben Adler',
    role: 'Database engineer',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'lina',
    name: 'Lina Petrov',
    role: 'Cloud engineer',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'omar',
    name: 'Omar Said',
    role: 'Developer tools',
    team: 'Engineering',
    managerId: 'mei'
  },
  {
    id: 'nora',
    name: 'Nora Haddad',
    role: 'iOS engineer',
    team: 'Engineering',
    managerId: 'jakub'
  },
  {
    id: 'tom',
    name: 'Tom Fischer',
    role: 'Android engineer',
    team: 'Engineering',
    managerId: 'jakub'
  },
  {
    id: 'elif',
    name: 'Elif Kaya',
    role: 'Account manager',
    team: 'Sales',
    managerId: 'sara'
  },
  {
    id: 'paul',
    name: 'Paul Jansen',
    role: 'Account manager',
    team: 'Sales',
    managerId: 'sara'
  }
]
