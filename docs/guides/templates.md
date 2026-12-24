# Copy a finished view

Take a finished graph view into your React app, pass your own records and change
what you like. The files belong to you after copying.

[Open the templates](../../templates/index.html).

| Template                                                          | Your data                                    | What people can do                                 |
| ----------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------- |
| [Org chart](../../templates/index.html#org-chart)                 | People with the ID of their manager          | Close teams, find a person, see who they report to |
| [Family tree](../../templates/index.html#family-tree)             | People with the IDs of parents and partner   | Follow ancestors and descendants                   |
| [Network plan](../../templates/index.html#network-plan)           | Devices, sites and links                     | See busy links and what a failure cuts off         |
| [Fraud detection](../../templates/index.html#fraud-detection)     | Accounts and the phone, card or address used | Review groups of accounts that share details       |
| [Company ownership](../../templates/index.html#company-ownership) | People, companies and percentages            | See each person's total share and how it adds up   |
| [Database schema](../../templates/index.html#database-schema)     | Tables, columns and foreign keys             | Follow references, find and move tables            |

## Add a template

If your project uses shadcn, one command installs the packages and creates the
files in your components folder:

```sh
npx shadcn@latest add https://graphspotlight.dev/templates/r/org-chart.json
```

Without shadcn, install the packages and copy the three files that the page
shows under **Files**:

```sh
npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/renderer
```

Tailwind is not needed. Each template brings one small CSS file.

## Pass your data

A template takes plain records and turns them into a graph itself:

```tsx
import { OrgChart } from './components/org-chart/org-chart'

const people = [
  {
    id: 'ines',
    name: 'Ines Moreau',
    role: 'Chief executive',
    team: 'Management'
  },
  {
    id: 'tariq',
    name: 'Tariq Aziz',
    role: 'Engineering',
    team: 'Engineering',
    managerId: 'ines'
  }
]

export function Team() {
  return (
    <div style={{ height: 600 }}>
      <OrgChart people={people} theme="light" />
    </div>
  )
}
```

The view fills its parent, so give the parent a height. Create the records
outside the component or with `useMemo`. A new array arranges the graph again.
`theme` is `light` or `dark`, and `onSelect` reports the selected record.
References to records that do not exist are ignored.

## Change the look

Colors, fonts and sizes stand at the top of the component file. The colors of
the area around the graph are variables in the CSS file.

The templates suit views of up to about a hundred nodes. For more, show a part
of the data or start with the [large graph options](./gpu.md).

The company ownership view adds up direct and indirect shares. The threshold of
25 % is a setting, not legal advice. The fraud detection view points to accounts
worth a review and proves nothing by itself.
