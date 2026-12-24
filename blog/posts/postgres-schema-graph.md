---
title: Draw your Postgres tables as a graph
description: One SQL query reads tables and foreign keys from the system catalogs. A small React page draws them and shows what depends on a table.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/postgres-schema-graph/cover.webp
coverAlt: A graph of 68 database tables with salesorderheader selected. Blue arrows lead to the tables it references, orange arrows come from the two tables that reference it.
---

You have to change a table in a database with dozens of them. Before you touch it, you want to know which tables point at it, through which columns, and what it points at itself. `\d orders` in `psql` answers that for one table. To follow the next step you run it again, and again.

In this tutorial you build a page that shows the whole schema at once. One SQL query collects tables and foreign keys as JSON, `psql` saves the file, and a small React page draws it. This is the finished page:

```demo
{ "src": "/blog/demos/postgres-schema-graph/index.html", "title": "68 tables and 90 foreign keys. Select a table or search for one.", "height": 640, "phoneHeight": 760 }
```

The schema in the demo is [AdventureWorks for Postgres](https://github.com/lorint/AdventureWorks-for-Postgres), the MIT-licensed port of Microsoft's bicycle wholesaler sample. We loaded its table definitions and no rows.

You need Node 22.12 or later, `psql`, and a database you can connect to. No accounts. The page uses GraphSpotlight, our MIT-licensed library for looking at graphs, which is in public alpha.

## 1. Create the project

Make an empty folder with a `src` folder inside, and add these three files:

```json [package.json]
{
  "name": "postgres-schema-graph",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@graphspotlight/layouts": "0.1.0-alpha.3",
    "@graphspotlight/react": "0.1.0-alpha.3",
    "@graphspotlight/renderer": "0.1.0-alpha.3",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.3.0",
    "typescript": "^7.1.2",
    "vite": "^8.4.6"
  }
}
```

```json [tsconfig.json]
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client"],
    "resolveJsonModule": true,
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <link rel="icon" href="data:," />
    <title>Database tables</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Run `npm install`. You should see it finish without errors.

## 2. Ask the catalogs for tables and keys

Postgres describes itself in tables of its own, the system catalogs. This query reads four of them and returns a single JSON value:

```sql [schema.sql]
with tables as (
  select c.oid, n.nspname as schema, c.relname as name,
    format('%I.%I', n.nspname, c.relname) as id
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition
    and n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
), table_list as (
  select t.id, json_build_object(
    'id', t.id, 'schema', t.schema, 'name', t.name,
    'columns', (
      select coalesce(json_agg(json_build_object(
        'name', a.attname,
        'type', format_type(a.atttypid, a.atttypmod),
        'notNull', a.attnotnull
      ) order by a.attnum), '[]')
      from pg_attribute a
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
    ),
    'primaryKey', (
      select coalesce(json_agg(a.attname order by k.position), '[]')
      from pg_constraint p
      cross join unnest(p.conkey) with ordinality as k(attnum, position)
      join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
      where p.conrelid = t.oid and p.contype = 'p'
    )
  ) as item
  from tables t
), key_list as (
  select source.id, f.conname, json_build_object(
    'name', f.conname, 'from', source.id, 'to', target.id,
    'columns', (
      select json_agg(json_build_object('from', a.attname, 'to', b.attname)
        order by k.position)
      from unnest(f.conkey, f.confkey)
        with ordinality as k(from_column, to_column, position)
      join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.from_column
      join pg_attribute b on b.attrelid = f.confrelid and b.attnum = k.to_column
    )
  ) as item
  from pg_constraint f
  join tables source on source.oid = f.conrelid
  join tables target on target.oid = f.confrelid
  where f.contype = 'f' and f.conparentid = 0
)
select json_build_object(
  'tables', (select coalesce(json_agg(item order by id), '[]') from table_list),
  'foreignKeys', (
    select coalesce(json_agg(item order by id, conname), '[]') from key_list
  )
);
```

It is long because of the cases that a shorter query gets wrong. Here is what each part does.

**Which tables.** `relkind` is `r` for a table and `p` for a partitioned one, so views and indexes stay out. `relispartition` drops the individual partitions, or a table split by month would appear dozens of times.

**A safe name.** `format('%I.%I', …)` joins schema and table and adds quotes where SQL needs them. Two tables called `address` in different schemas get different IDs, and so do awkward names: a table named `import.log` becomes `"Old Data"."import.log"`. You can paste the ID straight into a query.

**Column pairs.** `pg_constraint` stores a foreign key as two arrays of column numbers: `conkey` on the referencing side and `confkey` on the referenced side. The first entries belong together, then the second ones. `unnest` with both arrays keeps those pairs in one row, and `with ordinality` keeps their order. A key over `(tenant_id, order_id)` therefore stays one key with two pairs.

**One object per constraint.** The query never groups by table. If an order has a billing address and a shipping address, you get two keys between the same two tables. A table that references itself is no special case either: `from` and `to` are equal.

**Partitions again.** Postgres also stores copies of a key for the partitions involved. The original has `conparentid = 0`. That column arrived in Postgres 11, so the query needs at least that version.

**Tables without keys.** `tables` and `foreignKeys` are separate lists, so a table does not need a key to appear. `coalesce` turns "no rows" into `[]`, because `json_agg` returns null for an empty set.

Many answers to this question use `information_schema`. It has a catch: its [`referential_constraints` view](https://www.postgresql.org/docs/current/infoschema-referential-constraints.html) shows only keys on tables you may write to. With a read-only login you get an empty list and no error. The catalogs do not filter like that. In our test, a role without any rights on the tables got the same file as the owner.

## 3. Save the result with psql

Put your connection string into `DATABASE_URL`, then run:

```sh
psql "$DATABASE_URL" --no-psqlrc --tuples-only --no-align \
  --set=ON_ERROR_STOP=1 --file=schema.sql --output=src/schema.json
```

`--tuples-only` removes the column heading and the row count, and `--no-align` removes the padding, so only the JSON is left. `--no-psqlrc` ignores personal settings that could add something. In PowerShell, write `$env:DATABASE_URL` and put the command on one line.

You should see no output, and a `src/schema.json` that starts with `{"tables" :`. Check it:

```sh
node -p "const s = require('./src/schema.json'); s.tables.length + ' tables, ' + s.foreignKeys.length + ' keys'"
```

For the sample it prints `68 tables, 90 keys`. The query reads no rows from your tables, but names of tables and columns can be confidential too. They become part of the page, so think about that before you publish it.

If you have no suitable database at hand, create an empty one and run this. It is made up, and has one of each difficult case:

```sql
create schema shop;
create schema staff;
create schema "Old Data";
create table staff.employee (
  id int primary key,
  manager_id int references staff.employee
);
create table shop.address (id int primary key, city text not null);
create table shop."order" (
  tenant_id int,
  id int,
  billing_address_id int not null references shop.address,
  shipping_address_id int references shop.address,
  handled_by int references staff.employee,
  primary key (tenant_id, id)
);
create table shop.order_line (
  tenant_id int,
  order_id int,
  line int,
  primary key (tenant_id, order_id, line),
  foreign key (tenant_id, order_id) references shop."order"
);
create table "Old Data"."import.log" (message text);
```

## 4. Turn tables into nodes and keys into edges

```ts [src/schema.ts]
import json from './schema.json'

export interface Table {
  id: string
  schema: string
  name: string
  columns: { name: string; type: string; notNull: boolean }[]
  primaryKey: string[]
}

export interface ForeignKey {
  name: string
  from: string
  to: string
  columns: { from: string; to: string }[]
}

export const {
  tables,
  foreignKeys
}: { tables: Table[]; foreignKeys: ForeignKey[] } = json

export const pairs = (key: ForeignKey) =>
  key.columns.map(({ from, to }) => `${from} = ${to}`).join(', ')

export const graph = {
  nodes: tables.map((table) => ({
    id: table.id,
    label: table.name,
    data: table
  })),
  edges: foreignKeys.map((key) => ({
    // Two tables can use the same constraint name.
    id: `${key.from} ${key.name}`,
    source: key.from,
    target: key.to,
    directed: true,
    label: pairs(key),
    data: key
  }))
}
```

Which way should the arrow point? We draw it from the referencing table to the referenced one, the way the constraint is written: `order_line` references `order`. You can read an arrow as "refers to". A row in `order_line` cannot exist without its `order`. When you plan a change, look the other way: the tables whose arrows arrive at yours are the ones that may break.

Edge IDs contain the table because a constraint name does not have to be unique in the database.

Run `npx tsc`. You should see no output. The JSON import is checked against the two interfaces, so a changed query shows up here as a type error.

## 5. Draw the graph

Start `src/SchemaMap.tsx` with the parts that do not depend on React:

```tsx [src/SchemaMap.tsx]
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphRef,
  type GraphStyleRules
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'
import { graph, tables, type ForeignKey, type Table } from './schema'
import { TableDetails } from './TableDetails'

const layout = createHierarchicalLayout<Table, ForeignKey>({
  direction: 'LR',
  rankSpacing: 250,
  nodeSpacing: 40
})
const createRenderer = () =>
  new CanvasGraphRenderer<Table, ForeignKey>({
    labels: { minZoom: 0.1, nodeGap: 2, collisionPadding: 0 }
  })
const fit = { padding: 48 }
const colors = ['#2563eb', '#be185d', '#0f766e', '#4d7c0f', '#c2410c']
const schemas = [...new Set(tables.map((table) => table.schema))]
const colorOf = (schema = '') => colors[schemas.indexOf(schema) % colors.length]

function stylesFor(selected?: string): GraphStyleRules<Table, ForeignKey> {
  const near = new Set([selected])
  for (const { source, target } of graph.edges)
    if (source === selected || target === selected) near.add(source).add(target)
  return {
    nodes: [
      {
        id: 'schema',
        appearance: ({ id, data }) => {
          const visible = !selected || near.has(String(id))
          return {
            node: {
              fill: colorOf(data?.schema),
              radius: 8,
              opacity: visible ? 1 : 0.2
            },
            label: { visible }
          }
        }
      }
    ],
    edges: [
      {
        id: 'direction',
        when: () => selected !== undefined,
        appearance: ({ source, target }) => {
          if (source === selected)
            return { edge: { stroke: '#2f7de1', strokeWidth: 3 } }
          if (target === selected)
            return { edge: { stroke: '#d9730d', strokeWidth: 3 } }
          return { edge: { opacity: 0.08 }, label: { visible: false } }
        }
      }
    ]
  }
}
```

A hierarchical layout from left to right follows the arrows. Tables that reference others start on the left, and the tables everything rests on end up on the right. A table without keys has nothing to follow. It stays in the first column as a dot without lines, `transactionhistoryarchive` in the sample.

`stylesFor` returns rules that read each table and key. Without a selection, a node only gets the color of its schema. With one, the keys that leave the selected table turn blue, the keys that arrive turn orange, and the rest fades.

The component goes below, in the same file:

```tsx [src/SchemaMap.tsx]
type SchemaMapProps = { dark: boolean; start?: string }

export function SchemaMap({ dark, start }: SchemaMapProps) {
  const view = useRef<GraphRef<Table, ForeignKey>>(null)
  const [selected, setSelected] = useState(start)
  const [message, setMessage] = useState('')
  const styleRules = useMemo(() => stylesFor(selected), [selected])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = String(new FormData(event.currentTarget).get('table')).trim()
    const found =
      tables.find(({ id, name }) => id === text || name === text) ??
      tables.find(({ id }) => id.toLowerCase().includes(text.toLowerCase()))
    setMessage(found ? '' : `No table matches "${text}".`)
    if (!found) return
    setSelected(found.id)
    view.current?.fitToView(fit)
  }

  return (
    <div className="schema-map">
      <form onSubmit={search}>
        <input name="table" list="tables" aria-label="Table name" required />
        <datalist id="tables">
          {tables.map(({ id }) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <button>Find table</button>
        <button type="button" onClick={() => view.current?.fitToView(fit)}>
          Show all
        </button>
        <span role="status">{message}</span>
      </form>
      <ul className="legend">
        {schemas.map((schema) => (
          <li key={schema} style={{ borderColor: colorOf(schema) }}>
            {schema}
          </li>
        ))}
      </ul>
      <Graph
        ref={view}
        className="graph"
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        styleRules={styleRules}
        rendererFactory={createRenderer}
        theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
        tooltip
        ariaLabel="Tables and foreign keys"
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected(selectedNodeIds[0]?.toString())
        }
      />
      <TableDetails id={selected} onSelect={setSelected} />
    </div>
  )
}
```

The search tries an exact name first and then any ID that contains the text. If two schemas have a table of the same name, type the full ID or pick it from the suggestions. The optional `start` selects a table when the page opens, as in the demo above. `tooltip` shows the name of a table under the pointer, and the columns of a key.

## 6. Show columns and keys

The panel lists both directions separately. Each table name is a button, so you can walk from table to table:

```tsx [src/TableDetails.tsx]
import { foreignKeys, pairs, tables } from './schema'

export function TableDetails(props: {
  id?: string
  onSelect: (id: string) => void
}) {
  const table = tables.find(({ id }) => id === props.id)
  if (!table)
    return <aside className="details">Select a table to see its keys.</aside>

  const keyList = (title: string, end: 'from' | 'to') => {
    const other = end === 'from' ? 'to' : 'from'
    const keys = foreignKeys.filter((key) => key[end] === table.id)
    return (
      <section className={end}>
        <h3>{`${title} (${keys.length})`}</h3>
        {keys.map((key) => (
          <p key={`${key.from} ${key.name}`}>
            <button onClick={() => props.onSelect(key[other])}>
              {key[other]}
            </button>
            <br />
            {pairs(key)}
          </p>
        ))}
      </section>
    )
  }

  return (
    <aside className="details" aria-live="polite">
      <h2>{table.id}</h2>
      {keyList('References', 'from')}
      {keyList('Referenced by', 'to')}
      <h3>{`Columns (${table.columns.length})`}</h3>
      {table.columns.map(({ name, type, notNull }) => (
        <p key={name}>
          <b>{name}</b> {type}
          {table.primaryKey.includes(name) && ', primary key'}
          {!notNull && ', can be null'}
        </p>
      ))}
    </aside>
  )
}
```

```tsx [src/main.tsx]
import { createRoot } from 'react-dom/client'
import { SchemaMap } from './SchemaMap'
import './style.css'

const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(<SchemaMap dark={dark} />)
```

Last, a short `src/style.css`. The graph fills its grid cell, and the cell gets its height from `100vh`. Without a height, the graph would stay blank.

```css
body {
  margin: 0;
  font:
    15px/1.4 system-ui,
    sans-serif;
  color-scheme: light dark;
}
.schema-map {
  display: grid;
  grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr) 320px;
  gap: 8px 16px;
  box-sizing: border-box;
  height: 100vh;
  padding: 12px;
}
form,
.legend {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / -1;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.legend li {
  padding-left: 6px;
  border-left: 12px solid;
}
.details {
  overflow: auto;
}
.details section {
  padding-left: 10px;
  border-left: 4px solid #2f7de1;
}
.details .to {
  border-color: #d9730d;
}
@media (max-width: 800px) {
  .schema-map {
    grid-template: auto auto minmax(0, 3fr) minmax(0, 2fr) / minmax(0, 1fr);
  }
}
```

Run `npm run dev` and open the address it prints. You should see your tables in columns. Search for one: its neighbors stay bright, and the panel lists every key with its columns. The made-up schema looks like this:

![Five tables. order_line points to order with a pair of columns, order points to address twice and to employee once, employee has a loop, and import.log has no lines.](/blog/media/postgres-schema-graph/key-shapes.webp 'The made-up schema: a composite key, two keys between the same tables, a self reference and a table without keys.')

You can also use the keyboard. Press Tab until the graph has the focus, move with the arrow keys, and select with Enter.

## What it does not tell you

- **Only declared keys.** If your application joins on `customer_id` without a constraint, there is no line. Views, triggers and functions can depend on a table as well, and this query does not look at them.
- **Keys declared on a single partition** are left out, because partitions are. If you define foreign keys on each partition, the parent looks unconnected, and the tables they reference show too few incoming keys.
- **One moment in time.** The file is a snapshot. Run the `psql` command again after a migration.
- **Not every name fits.** In the full view of 68 tables, names that would cover each other are hidden until you zoom in or hover. That can also happen to a neighbor of the selected table; the panel always lists all of them. On a phone, the search is easier to use than the small dots.

We ran the query on Postgres 16.16 with `psql`, and on Postgres 19.0 inside [PGlite](https://github.com/electric-sql/pglite), which runs Postgres in Node. Both gave the same file, byte for byte. We have not tried other versions.

## Larger databases

With several hundred tables, one picture stops being readable. The simplest cut is by schema: add `and n.nspname in ('sales', 'person')` to the first part of the query. Keys to tables outside the selection then disappear too, so remember that the picture has an edge. You can also keep the full file and hide tables on the page with [view filters](/docs/concepts/composable-views.html).

If you would rather see the columns of each table as cards, there is a finished [database schema template](/templates/index.html#database-schema) to copy into a React app. It takes tables, columns and keys as plain records.

From here, [Common tasks](/docs/guides/common-tasks.html) has short recipes for exporting a PNG, centering a table or drawing nodes as cards. If columns from left to right do not suit your schema, [Choosing a graph layout](/blog/choosing-a-graph-layout/index.html) compares the alternatives. GraphSpotlight is still an alpha, and its API can change, which is why `package.json` pins the exact version.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
