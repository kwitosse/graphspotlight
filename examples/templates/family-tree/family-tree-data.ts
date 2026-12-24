import type { Person } from './family-tree'

/** Sample data. This family is invented. Replace it with your own records. */
export const people: Person[] = [
  { id: 'johan', name: 'Johan Dahl', born: 1931, died: 2008 },
  {
    id: 'astrid',
    name: 'Astrid Dahl',
    born: 1934,
    died: 2019,
    partnerId: 'johan'
  },
  { id: 'kwame', name: 'Kwame Boadu', born: 1936, died: 2011 },
  { id: 'esi', name: 'Esi Boadu', born: 1940, partnerId: 'kwame' },
  { id: 'lars', name: 'Lars Dahl', born: 1957, parentIds: ['johan', 'astrid'] },
  {
    id: 'karin',
    name: 'Karin Dahl',
    born: 1960,
    parentIds: ['johan', 'astrid'],
    partnerId: 'samuel'
  },
  {
    id: 'samuel',
    name: 'Samuel Boadu',
    born: 1958,
    parentIds: ['kwame', 'esi']
  },
  { id: 'grace', name: 'Grace Boadu', born: 1965, parentIds: ['kwame', 'esi'] },
  {
    id: 'nils',
    name: 'Nils Boadu',
    born: 1986,
    parentIds: ['karin', 'samuel']
  },
  { id: 'priya', name: 'Priya Nair', born: 1987, partnerId: 'nils' },
  {
    id: 'elin',
    name: 'Elin Boadu',
    born: 1989,
    parentIds: ['karin', 'samuel']
  },
  { id: 'mateo', name: 'Mateo Rivera', born: 1988, partnerId: 'elin' },
  { id: 'daniel', name: 'Daniel Boadu', born: 1994, parentIds: ['grace'] },
  { id: 'asha', name: 'Asha Boadu', born: 2018, parentIds: ['nils', 'priya'] },
  {
    id: 'sofia',
    name: 'Sofia Rivera',
    born: 2016,
    parentIds: ['elin', 'mateo']
  },
  { id: 'leo', name: 'Leo Rivera', born: 2020, parentIds: ['elin', 'mateo'] }
]
