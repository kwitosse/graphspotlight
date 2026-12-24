import type { Draft } from './share'

export interface Sample extends Draft {
  id: string
  /** The format as people know it. */
  format: string
}

const draft = { columns: {}, settings: {} }

export const samples: Sample[] = [
  {
    ...draft,
    id: 'list',
    format: 'Text',
    title: 'Online shop',
    text: `# One connection per line
Web shop -> Gateway
Mobile app -> Gateway
Gateway -> Search
Gateway -> Catalog
Gateway -> Cart
Gateway -> Accounts
Cart -> Checkout
Checkout -> Payments: charge
Checkout -> Orders
Cart -> Stock: reserve
Payments -> Fraud check
Orders -> Shipping
Orders -> Mailer: receipt
Shipping -> Stock
Search -> Catalog

# Details are optional
Web shop: team=Front end
Mobile app: team=Front end
Gateway: team=Platform
Accounts: team=Platform
Mailer: team=Platform
Search: team=Discovery
Catalog: team=Discovery
Cart: team=Buying
Checkout: team=Buying
Payments: team=Buying
Fraud check: team=Buying
Orders: team=Fulfillment
Shipping: team=Fulfillment
Stock: team=Fulfillment
`
  },
  {
    ...draft,
    id: 'table',
    format: 'CSV',
    title: 'Theater company',
    settings: { sizeBy: 'years' },
    text: `id,name,manager,department,years
1,Mara Lind,,Direction,14
2,Jonas Achebe,1,Stage,9
3,Priya Nair,1,Music,11
4,Tomás Vega,1,Office,6
5,Elif Kaya,2,Stage,4
6,Noah Brandt,2,Stage,2
7,Wanda Osei,2,Costumes,12
8,Lukas Moreau,7,Costumes,3
9,Hana Sato,3,Music,8
10,Pavel Novak,3,Music,5
11,Ines Duarte,9,Music,1
12,Sam Whitlock,4,Office,7
13,Rosa Bellini,4,Office,2
14,Omar Haddad,5,Stage,1
`
  },
  {
    ...draft,
    id: 'json',
    format: 'JSON',
    title: 'Who meets whom in a novel',
    settings: { sizeBy: '#connections' },
    text: JSON.stringify(
      {
        nodes: [
          ['Clara', 'Harbor'],
          ['Emil', 'Harbor'],
          ['Old Bram', 'Harbor'],
          ['Captain Roos', 'Harbor'],
          ['Jette', 'Harbor'],
          ['Dr. Weiss', 'Town'],
          ['Mayor Holm', 'Town'],
          ['Inspector Falk', 'Town'],
          ['Greta', 'Town'],
          ['The baker', 'Town'],
          ['Sister Agnes', 'Island'],
          ['Tilde', 'Island'],
          ['The keeper', 'Island'],
          ['Aron', 'Island']
        ].map(([id, group]) => ({ id, group })),
        links: [
          ['Clara', 'Emil'],
          ['Clara', 'Old Bram'],
          ['Clara', 'Captain Roos'],
          ['Clara', 'Jette'],
          ['Clara', 'Dr. Weiss'],
          ['Clara', 'Inspector Falk'],
          ['Clara', 'Tilde'],
          ['Clara', 'The keeper'],
          ['Emil', 'Captain Roos'],
          ['Emil', 'Jette'],
          ['Old Bram', 'Captain Roos'],
          ['Jette', 'Old Bram'],
          ['Dr. Weiss', 'Mayor Holm'],
          ['Dr. Weiss', 'Greta'],
          ['Inspector Falk', 'Mayor Holm'],
          ['Inspector Falk', 'Greta'],
          ['Inspector Falk', 'The baker'],
          ['Mayor Holm', 'The baker'],
          ['Mayor Holm', 'Greta'],
          ['Sister Agnes', 'Tilde'],
          ['Sister Agnes', 'The keeper'],
          ['Tilde', 'The keeper'],
          ['Tilde', 'Aron'],
          ['Aron', 'The keeper'],
          ['Captain Roos', 'The keeper']
        ].map(([source, target]) => ({ source, target, directed: false }))
      },
      null,
      1
    ).replace(
      /\{\s+([^{}[\]]+?)\s+\}/g,
      (_, body: string) => `{ ${body.replace(/\s*\n\s*/g, ' ')} }`
    )
  },
  {
    ...draft,
    id: 'mermaid',
    format: 'Mermaid',
    title: 'Release process',
    text: `flowchart LR
  subgraph Build
    code[Write code] --> review{Review}
    review -->|changes| code
  end
  subgraph Check
    review -->|approved| tests[Run tests]
    review -->|approved| preview[Preview site]
    review -->|approved| audit[Security audit]
    tests & preview & audit --> decide{Ready?}
  end
  subgraph Release
    decide -->|yes| publish[Publish]
    publish --> notes[Release notes]
    publish --> watch[Watch errors]
    publish --> tell[Tell customers]
  end
`
  },
  {
    ...draft,
    id: 'dot',
    format: 'Graphviz',
    title: 'Life of a ticket',
    text: `digraph ticket {
  rankdir=LR
  node [shape=box, style="rounded,filled", fillcolor="#dfe7ff", color="#3455ef"]

  new     [label="New ticket", shape=circle, fillcolor="#3455ef"]
  sort    [label="Sort", team=Support]
  known   [label="Known problem?", shape=diamond, fillcolor="#ffe9b8", color="#b7791f"]
  answer  [label="Send answer", team=Support]
  repair  [label="Repair", team=Engineering]
  test    [label="Test", team=Engineering]
  wait    [label="Wait for customer", fillcolor="#eef0f4", color="#8a94a8"]
  closed  [label="Closed", shape=octagon, fillcolor="#c9f0de", color="#0f766e"]

  new -> sort -> known
  known -> answer [label="yes"]
  known -> repair [label="no"]
  repair -> test
  test -> repair [label="fails", style=dashed, color="#b4235a"]
  test -> answer [label="passes"]
  answer -> wait -> closed
  wait -> sort [label="still broken", style=dashed, color="#b4235a"]
}
`
  }
]
