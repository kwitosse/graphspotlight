# GraphSpotlight for AI assistants

Ask Claude, Cursor or VS Code for a graph and get one you can use, right in the
chat. It is an [MCP](https://modelcontextprotocol.io) server with an interactive
view ([MCP Apps](https://github.com/modelcontextprotocol/ext-apps)).

> Show me how our checkout services depend on each other.
>
> Now add the fraud check between orders and payments.
>
> What breaks if the database is down? Mark it.
>
> Show /Users/me/services.csv as a graph, colored by team.

- **Appears while the assistant writes.** Zoom, search, click a node for its
  details, ask about it with one click, or save a picture.
- **Changes without a jump.** In the default layout, known nodes keep their place
  when the assistant adds something.
- **Files stay out of the chat.** The assistant names a file and the server draws
  it. The assistant gets a summary, and the list of edges if there are few.
- **No account, no key, no network.** The server runs on your computer and the
  view loads nothing from the internet.

This is an early version. **It is not published yet**, so the commands with `npx`
work only after the first release. Until then, [build it](#from-the-repository).

## Install

Node.js 20 or newer is required, except for the package for Claude Desktop, which
uses the Node.js that comes with the app.

**Claude Desktop.** Double click `graphspotlight-<version>.mcpb` and confirm.

**Cursor.** Add this to `~/.cursor/mcp.json`, or to `.cursor/mcp.json` in a project:

```json
{
  "mcpServers": {
    "graphspotlight": {
      "command": "npx",
      "args": ["-y", "@graphspotlight/mcp"]
    }
  }
}
```

**VS Code.** Add this to `.vscode/mcp.json`:

```json
{
  "servers": {
    "graphspotlight": {
      "command": "npx",
      "args": ["-y", "@graphspotlight/mcp"]
    }
  }
}
```

**Claude Code.** It cannot show views in the terminal. You get a page to open in
the browser instead:

```sh
claude mcp add graphspotlight -- npx -y @graphspotlight/mcp
```

**Claude on the web or phone, and ChatGPT** accept only servers with a public
address. See [Host it](#host-it).

## Tools

| Tool              | What it does                                                                       |
| ----------------- | ---------------------------------------------------------------------------------- |
| `show_graph`      | Shows nodes and edges with colors, sizes, details and one of five layouts          |
| `update_graph`    | Adds, changes, removes or marks parts of a graph that is already shown             |
| `show_graph_file` | Shows a CSV, TSV, JSON, Mermaid or text file                                       |
| `follow_edges`    | Finds what depends on a node, what it depends on, or the shortest path between two |

The view itself uses two more tools, `load_graph` and `save_positions`. Assistants
that support views do not offer them to the model.

## Files

- **CSV and TSV** with a header and one row per edge, in columns such as `source`
  and `target`, or `from` and `to`.
- **JSON** with `nodes` and `edges`.
- **Mermaid** flowcharts (`.mmd`, `.mermaid`).
- **Text** with lines such as `a -> b`.

## Limits

- 2,000 nodes and 6,000 edges per graph, and 4 MB per file.
- Graphs are kept in memory. After a restart of the assistant, old graphs in a chat
  cannot be changed. Ask for the graph again.
- In a narrow chat, a graph from left to right runs from top to bottom instead, so
  that its names stay readable.
- In VS Code, a question about a node appears in the input box. You send it
  yourself.

## Privacy

The server reads only the files that the assistant names, and only the types
listed above. It has no access to the network and sends no usage data. What you
write in the chat, the graphs the assistant creates and the summaries it gets
from the server go to the provider of the assistant, as always.

For assistants without views, the server writes a page into a temporary folder that
only your user can read.

## Host it

`@graphspotlight/mcp/worker` is a handler with a `fetch` function, for example for
Cloudflare Workers. It answers under `/mcp`, stores nothing and offers only
`show_graph`.

```ts
export { default } from '@graphspotlight/mcp/worker'
```

To try the same on your computer, run `graphspotlight-mcp --http` and connect to
`http://127.0.0.1:3917/mcp`.

## From the repository

```sh
pnpm install
pnpm build
pnpm mcp:build    # writes mcp/dist
pnpm mcp:check    # runs server and view in a browser
pnpm mcp:bundle   # writes the package for Claude Desktop to mcp/dist-bundle
```

Then use `node` as the command and the absolute path of `mcp/dist/cli.js` as its
argument.

The view shares its drawing code with the [Python package](../python/README.md)
in `python/js`.

## License

MIT
