import type { Person } from './org-chart'

/** Sample data. Replace it with people from your HR system or database. */
export const people: Person[] = [
  {
    id: 'ines',
    name: 'Ines Moreau',
    role: 'Chief executive',
    team: 'Management'
  },
  {
    id: 'tariq',
    name: 'Tariq Aziz',
    role: 'Head of engineering',
    team: 'Engineering',
    managerId: 'ines'
  },
  {
    id: 'hanna',
    name: 'Hanna Berg',
    role: 'Head of design',
    team: 'Design',
    managerId: 'ines'
  },
  {
    id: 'luis',
    name: 'Luis Ortega',
    role: 'Head of sales',
    team: 'Sales',
    managerId: 'ines'
  },
  {
    id: 'mei',
    name: 'Mei Tanaka',
    role: 'Platform lead',
    team: 'Engineering',
    managerId: 'tariq'
  },
  {
    id: 'jakub',
    name: 'Jakub Nowak',
    role: 'Mobile lead',
    team: 'Engineering',
    managerId: 'tariq'
  },
  {
    id: 'amara',
    name: 'Amara Okafor',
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
