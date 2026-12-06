import type { WorkbookMapping, WorkbookSnapshot } from './converter.js'

// The sheets are intentionally in a different order from the graph mapping.
export const syntheticWorkbook = {
  sheets: [
    {
      name: 'Connections',
      rows: [
        ['Link key', 'From code', 'To code', 'Delay'],
        ['L01', '001', '1', 0],
        ['L02', '1', '014', null]
      ]
    },
    {
      name: 'Services',
      rows: [
        [
          'Node code',
          'Name',
          'Capacity',
          'Active',
          'Commissioned',
          'Serial',
          'Note'
        ],
        [
          '001',
          'Loading bay',
          0,
          false,
          { kind: 'date', iso: '2024-02-29' },
          40729,
          null
        ],
        [null, null],
        ['1', 'Route hub', -2.5, true, '2024-02-29', '40729', ''],
        ['014', null]
      ]
    }
  ]
} satisfies WorkbookSnapshot

export const mapping = {
  nodes: {
    sheet: 'Services',
    id: 'Node code',
    label: 'Name',
    data: ['Capacity', 'Active', 'Commissioned', 'Serial', 'Note']
  },
  edges: {
    sheet: 'Connections',
    id: 'Link key',
    source: 'From code',
    target: 'To code',
    data: ['Delay']
  }
} satisfies WorkbookMapping

export const alternativeCsv = {
  nodes: {
    text:
      'Node code,Name,Capacity,Active,Commissioned,Serial,Note\n' +
      '001,Loading bay,0,false,2024-02-29,40729,\n' +
      '1,Route hub,-2.5,true,2024-02-29,40729,\n' +
      '014,,,,,,\n',
    columns: { id: 'Node code', label: 'Name' }
  },
  edges: {
    text: 'Link key,From code,To code,Delay\nL01,001,1,0\nL02,1,014,\n',
    columns: { id: 'Link key', source: 'From code', target: 'To code' }
  }
}
