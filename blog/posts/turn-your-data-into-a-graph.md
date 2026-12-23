---
title: Turn a table, JSON or a Mermaid diagram into a graph
description: Paste text, CSV, JSON or a Mermaid flowchart into a browser playground, check what it guessed, and copy the React, Vue or TypeScript code.
date: 2026-12-23
topic: Playground
cover: /blog/media/turn-your-data-into-a-graph/cover.webp
coverAlt: The playground with a short text on the left and the resulting graph of seven connected services in three colors on the right.
---

Most graph data starts as two columns: who reports to whom, which service calls which, what blocks what. You can read ten such rows. At fifty, you want a picture, and you don't want to write a parser, pick a layout and set up a project to find out whether the picture helps.

The [GraphSpotlight playground](/playground/index.html) is a page for that moment. You paste the data, look at the graph, and take the code with you if it is worth keeping. There is no account and nothing to install.

We will use one small, made-up data set throughout: the booking system of a bicycle repair shop, with seven parts and six connections.

## Start with two columns

This is enough to get a graph:

```csv [bookings.csv]
from,to
Booking page,Booking service
Booking service,Calendar
Booking service,Payments
Booking service,Mailer
Payments,Bank
Calendar,Workshop screen
```

Every name that appears in either column becomes a node. Every row becomes an arrow from the first name to the second.

A third column called `type` or `label` becomes the text on the arrow. To describe the nodes themselves, add a second table after a blank line:

```csv [bookings.csv]
from,to,type
Booking page,Booking service,request
Booking service,Calendar,reserve
Booking service,Payments,deposit
Booking service,Mailer,confirm
Payments,Bank,charge
Calendar,Workshop screen,show

id,team
Booking page,Web
Booking service,Web
Calendar,Workshop
Workshop screen,Workshop
Payments,Office
Bank,Office
Mailer,Office
```

The nodes are now colored by team, with a legend. Cells copied from a spreadsheet work the same way, because tabs and semicolons are recognized as separators too.

## The same graph as text

If the data is still in your head, typing arrows is quicker than typing a table:

```text [bookings.txt]
Booking page -> Booking service: request
Booking service -> Calendar: reserve
Booking service -> Payments: deposit
Booking service -> Mailer: confirm
Payments -> Bank: charge
Calendar -> Workshop screen: show

# Lines without an arrow describe a node
Booking page: team=Web
Booking service: team=Web
Calendar: team=Workshop
Workshop screen: team=Workshop
Payments: team=Office
Bank: team=Office
Mailer: team=Office
```

`A -- B` makes a connection without a direction, and `A -> B -> C` makes a chain.

## The same graph as JSON

```json [bookings.json]
{
  "nodes": [
    { "id": "Booking page", "team": "Web" },
    { "id": "Booking service", "team": "Web" },
    { "id": "Calendar", "team": "Workshop" },
    { "id": "Workshop screen", "team": "Workshop" },
    { "id": "Payments", "team": "Office" },
    { "id": "Bank", "team": "Office" },
    { "id": "Mailer", "team": "Office" }
  ],
  "edges": [
    {
      "source": "Booking page",
      "target": "Booking service",
      "type": "request"
    },
    { "source": "Booking service", "target": "Calendar", "type": "reserve" },
    { "source": "Booking service", "target": "Payments", "type": "deposit" },
    { "source": "Booking service", "target": "Mailer", "type": "confirm" },
    { "source": "Payments", "target": "Bank", "type": "charge" },
    { "source": "Calendar", "target": "Workshop screen", "type": "show" }
  ]
}
```

The playground also reads the JSON shapes used by D3, React Flow, Cytoscape, vis-network and Graphology, plain lists of connections, and trees with nested `children`. It takes nodes, edges and their fields. Positions and styles stay behind.

## The same graph as a Mermaid flowchart

```text [bookings.mmd]
flowchart LR
  subgraph Web
    page[Booking page]
    service[Booking service]
  end
  subgraph Workshop
    calendar[Calendar]
    screen[Workshop screen]
  end
  subgraph Office
    payments[Payments]
    bank[Bank]
    mailer[Mailer]
  end
  page -->|request| service
  service -->|reserve| calendar
  service -->|deposit| payments
  service -->|confirm| mailer
  payments -->|charge| bank
  calendar -->|show| screen
```

![The Mermaid text in the playground and the same seven nodes and six labeled arrows next to it](/blog/media/turn-your-data-into-a-graph/mermaid.webp 'The subgraphs set the colors here. The picture is the same as for the other three formats.')

A subgraph becomes a field called `group` on its nodes. It decides the color and does not draw a box. Mermaid's own styles are ignored.

## What it guesses

You never choose a format. The playground decides from the text and shows its answer below the editor, so check that line first. A few of its other guesses are worth knowing:

- **Columns.** It looks for names such as `source` and `target` or `from` and `to`. If it finds none, it takes the first two columns.
- **Trees.** A table with `id` and `manager` or `parent` is read as a hierarchy, with arrows from the manager to the employee.
- **Color.** A node field called `team`, `type`, `status` or similar sets the color if it has two to eight different values.
- **Layout.** Small directed graphs without cycles are drawn in layers. Most others get a force layout. You can change this under **Look**.

## What it cannot guess

The playground knows nothing about the meaning of your data, so some mistakes look like a perfectly good graph.

Take a ticket export with the columns `ticket`, `summary` and `blocked by`. None of these names is known, so the first two columns win and every ticket points to its own summary. The three menus below the editor fix this: set **From** to `blocked by` and **To** to `ticket`.

Spelling counts as well. `Booking service` and `Booking Service` are two nodes. If a table has no header, its first row can be mistaken for one, so add `from,to` on top.

Of Mermaid, only flowcharts are supported. A sequence diagram is currently read as plain text and gives you a few nonsense nodes instead of an error.

The page draws up to 2,000 nodes and 6,000 edges and reads up to one million characters. These are limits of the playground, not of the library.

## Take the code with you

**Code** shows a complete file for React, Vue or plain TypeScript, with your data, layout and colors in it. For React, the install command is:

```sh
npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/renderer
```

The component at the end of the generated file is short:

```tsx [MyGraph.tsx]
export function MyGraph() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 40, extent: 'rendered', maxZoom: 1.4 }}
      rendererFactory={createRenderer}
      theme={theme}
      styleRules={styleRules}
      style={{ width: '100%', height: 480 }}
      ariaLabel="Repair shop bookings"
    />
  )
}
```

`graph`, `layout`, `theme` and the rest are constants above it in the same file. Once nodes and edges together exceed 120, the data moves to a separate `graph.json`, which you download from the same panel.

One known problem in the current alpha: with the TypeScript version, some labels can be missing after a slow first load until you pan or zoom. The React and Vue versions did not show this in our check.

This is a starting point with a copy of your data. To load files from your users, validate them and report bad rows, follow the [CSV import guide](/docs/guides/csv-import.html).

## Share it, but read this first

**Share** makes a link that contains the whole text field, comments included, plus your choices under **Look**. The data is compressed, not encrypted, and sits after the `#` in the address. Browsers do not send that part to the server, so creating or opening the link uploads nothing to us.

Anyone who has the link has the data. It can also stay in your browser history and in the chat or mail app you send it with. If someone must not see the table, don't send them the link.

Long links can be cut off by some apps. The playground warns you above 8,000 characters and offers no link above 64,000.

## Try it with your own table

Open the [playground](/playground/index.html) and paste the first two columns of something you already have. The [playground guide](/docs/guides/playground.html) lists the full syntax. GraphSpotlight is a public alpha under the MIT license, and its APIs can still change, so pin the version you install.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
