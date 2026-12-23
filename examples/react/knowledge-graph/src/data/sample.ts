// A small, invented research database. People, papers and institutes are fictional.

export interface SampleNode {
  id: string
  label: string
  properties: Record<string, string | number>
}

export interface SampleRelationship {
  type: string
  from: string
  to: string
  properties: Record<string, string | number>
}

const institutes = [
  ['i1', 'Harbor Institute for Urban Ecology', 'Port Ellery', 1987],
  ['i2', 'Northfield Climate Lab', 'Northfield', 2004],
  ['i3', 'Linden Street Botanical Garden', 'Port Ellery', 1911],
  ['i4', 'Institute for City Water', 'Brackwater', 1996],
  ['i5', 'Open Air Sensor Collective', 'Tamsin Bay', 2015]
] as const

// id, name, broader topic
const topics = [
  ['t1', 'Urban climate', null],
  ['t2', 'Green roofs', 't1'],
  ['t3', 'Street trees', 't1'],
  ['t4', 'Night cooling', 't1'],
  ['t5', 'Air quality', 't1'],
  ['t6', 'Pollinators', 't2'],
  ['t7', 'Soil moisture', 't3'],
  ['t8', 'Rainwater storage', 't2']
] as const

// id, name, institute, there since, booked working time in percent
const people = [
  ['p1', 'Amara Lindqvist', 'i1', 2012, 88],
  ['p2', 'Tomás Verhoeven', 'i1', 2016, 64],
  ['p3', 'Noor Castellanos', 'i1', 2019, 97],
  ['p4', 'Ilse Okonjo', 'i1', 2021, 35],
  ['p5', 'Henrik Tanaka', 'i2', 2009, 72],
  ['p6', 'Priya Falkenrath', 'i2', 2014, 91],
  ['p7', 'Mateus Oyelaran', 'i2', 2018, 58],
  ['p8', 'Saoirse Demir', 'i2', 2022, 40],
  ['p9', 'Yuki Abernathy', 'i3', 2007, 66],
  ['p10', 'Lucía Bergstrøm', 'i3', 2015, 83],
  ['p11', 'Kofi Marchetti', 'i3', 2020, 29],
  ['p12', 'Freya Raghunathan', 'i4', 2011, 95],
  ['p13', 'Daniel Mbeki-Holt', 'i4', 2017, 77],
  ['p14', 'Zainab Kowalczyk', 'i4', 2020, 52],
  ['p15', 'Oskar Delacroix', 'i5', 2015, 69],
  ['p16', 'Mei Thorvaldsen', 'i5', 2018, 46]
] as const

// id, name, institute, records, used storage in percent
const datasets = [
  ['d1', 'Roof temperature survey', 'i2', 184_000, 74],
  ['d2', 'City tree inventory', 'i3', 61_250, 38],
  ['d3', 'Night air transects', 'i2', 9_400, 92],
  ['d4', 'Bee counts on 40 roofs', 'i1', 3_120, 21],
  ['d5', 'Soil probe network', 'i4', 720_500, 86],
  ['d6', 'Fine dust sensors', 'i5', 2_410_000, 97]
] as const

// id, title, year, authors, topics, datasets, cited papers
const papers = [
  [
    'a1',
    'How roofs cool a dense district',
    2016,
    ['p5', 'p1'],
    ['t2', 't4'],
    ['d1'],
    []
  ],
  ['a2', 'Shade maps for older streets', 2015, ['p9'], ['t3'], ['d2'], []],
  [
    'a3',
    'Measuring heat after sunset',
    2017,
    ['p5', 'p6'],
    ['t4', 't1'],
    ['d3'],
    ['a1']
  ],
  [
    'a4',
    'Wild bees above the fifth floor',
    2018,
    ['p1', 'p2'],
    ['t6', 't2'],
    ['d4'],
    []
  ],
  [
    'a5',
    'Water stress in young street trees',
    2018,
    ['p9', 'p12'],
    ['t3', 't7'],
    ['d2', 'd5'],
    ['a2']
  ],
  [
    'a6',
    'Storing storm rain on flat roofs',
    2017,
    ['p12', 'p13'],
    ['t8', 't2'],
    [],
    ['a1']
  ],
  [
    'a7',
    'Low-cost dust sensors in practice',
    2019,
    ['p15'],
    ['t5'],
    ['d6'],
    []
  ],
  [
    'a8',
    'Do trees clean the air on narrow streets?',
    2020,
    ['p15', 'p10'],
    ['t5', 't3'],
    ['d6', 'd2'],
    ['a7', 'a2']
  ],
  [
    'a9',
    'Flower mixes for thin soils',
    2020,
    ['p2', 'p10'],
    ['t6', 't2'],
    ['d4'],
    ['a4']
  ],
  [
    'a10',
    'A soil probe network for one city',
    2019,
    ['p13', 'p14'],
    ['t7'],
    ['d5'],
    ['a5']
  ],
  [
    'a11',
    'Cool corridors between parks',
    2020,
    ['p6', 'p7'],
    ['t4', 't3'],
    ['d3', 'd2'],
    ['a3', 'a2']
  ],
  [
    'a12',
    'Irrigation from roof tanks',
    2021,
    ['p12', 'p14'],
    ['t8', 't7'],
    ['d5'],
    ['a6', 'a10']
  ],
  [
    'a13',
    'Heat and dust on the same day',
    2021,
    ['p7', 'p16'],
    ['t5', 't1'],
    ['d6', 'd3'],
    ['a7', 'a3']
  ],
  [
    'a14',
    'Which roofs do pollinators choose?',
    2022,
    ['p3', 'p2'],
    ['t6'],
    ['d4', 'd1'],
    ['a4', 'a9']
  ],
  [
    'a15',
    'Tree pits that hold more water',
    2022,
    ['p11', 'p13'],
    ['t7', 't3'],
    ['d5'],
    ['a5', 'a10']
  ],
  [
    'a16',
    'Ten years of roof temperatures',
    2023,
    ['p5', 'p8'],
    ['t2', 't1'],
    ['d1'],
    ['a1', 'a3']
  ],
  [
    'a17',
    'Planning streets for cooler nights',
    2023,
    ['p6', 'p1', 'p9'],
    ['t4', 't1', 't3'],
    ['d3'],
    ['a11', 'a3']
  ],
  [
    'a18',
    'Community sensors and city planning',
    2023,
    ['p16', 'p15'],
    ['t5', 't1'],
    ['d6'],
    ['a7', 'a13']
  ],
  [
    'a19',
    'Nesting sites on extensive roofs',
    2024,
    ['p3', 'p4'],
    ['t6', 't2'],
    ['d4'],
    ['a14']
  ],
  [
    'a20',
    'Predicting dry soil a week ahead',
    2024,
    ['p14', 'p8'],
    ['t7', 't1'],
    ['d5'],
    ['a10', 'a15']
  ],
  [
    'a21',
    'Roof gardens during cloudbursts',
    2024,
    ['p13', 'p4'],
    ['t8', 't2'],
    ['d1'],
    ['a6', 'a12']
  ],
  [
    'a22',
    'A shared vocabulary for urban green',
    2025,
    ['p10', 'p1', 'p16'],
    ['t1'],
    ['d2'],
    ['a17', 'a18']
  ]
] as const

export const sampleNodes: SampleNode[] = [
  ...institutes.map(([id, name, city, founded]) => ({
    id,
    label: 'Institute',
    properties: { name, city, founded }
  })),
  ...topics.map(([id, name]) => ({ id, label: 'Topic', properties: { name } })),
  ...people.map(([id, name]) => ({
    id,
    label: 'Person',
    properties: { name }
  })),
  ...datasets.map(([id, name, , records]) => ({
    id,
    label: 'Dataset',
    properties: { name, records }
  })),
  ...papers.map(([id, title, year]) => ({
    id,
    label: 'Paper',
    properties: { title, year }
  }))
]

const link = (
  type: string,
  from: string,
  to: string,
  properties: SampleRelationship['properties'] = {}
): SampleRelationship => ({ type, from, to, properties })

export const sampleRelationships: SampleRelationship[] = [
  ...topics.flatMap(([id, , broader]) =>
    broader ? [link('PART_OF', id, broader)] : []
  ),
  ...people.map(([id, , institute, since, utilization]) =>
    link('WORKS_AT', id, institute, { since, utilization })
  ),
  ...datasets.map(([id, , institute, , utilization]) =>
    link('MAINTAINS', institute, id, { utilization })
  ),
  ...papers.flatMap(([id, title, year, authors, about, uses, cites]) => [
    ...authors.map((person, index) =>
      link('WROTE', person, id, { position: index + 1 })
    ),
    ...about.map((topic) => link('ABOUT', id, topic)),
    // Share of the agreed data volume a paper has used, invented but stable.
    ...uses.map((dataset, index) =>
      link('USES', id, dataset, {
        utilization: 20 + ((year * 7 + title.length * 13 + index * 29) % 80)
      })
    ),
    ...cites.map((paper) => link('CITES', id, paper))
  ])
]
