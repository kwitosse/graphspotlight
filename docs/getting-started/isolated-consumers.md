# Installed consumers, Workers and client boundaries

Install GraphSpotlight in your own app from npm or from supplied preview
tarballs, including Worker and Next.js setup. Start with the
[npm alpha starter](#run-the-starter-in-a-new-project) in a fresh project. The `@alpha` tag resolves to `0.1.0-alpha.0` for all 23 packages. Use the
private-preview instructions if you received matching preview tarballs. The
examples and local checks install outside the GraphSpotlight checkout.

## Try it in the browser

[Open the React starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
or the [TypeScript starter](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla).
Both install the published npm alpha. Edit `src/graph.ts` to show your own nodes
and edges.

## Run the starter in a new project

Use Node.js 22.13+ and npm. In an existing app, use the command for your
framework. For a new project, initialize npm and install Vite and TypeScript
in an empty folder outside the GraphSpotlight checkout:

```sh
npm init -y
npm install --save-dev --save-exact vite@5.4.21 typescript@5.9.3
```

The `@alpha` tag selects the prerelease. `--save-exact` records the resolved
version in your project.

[Vanilla](#vanilla) · [React](#react)

### Vanilla

<pre><code>npm install --save-exact @graphspotlight/core@alpha @graphspotlight/engine@alpha @graphspotlight/interactions@alpha @graphspotlight/layouts@alpha @graphspotlight/renderer@alpha</code></pre>

Use the [Vanilla starter guide](./vanilla.md) for the source files and first graph.

### React

<pre><code>npm install --save-exact @graphspotlight/core@alpha @graphspotlight/engine@alpha @graphspotlight/interactions@alpha @graphspotlight/layouts@alpha @graphspotlight/renderer@alpha @graphspotlight/react@alpha react@18.3.1 react-dom@18.3.1</code></pre>

Use the [React starter guide](./react.md) for the source files and first graph.
The React starter uses React and React DOM 18.3.1. For a fresh project, the
command above adds those dependencies. In an existing React project, retain
your compatible React dependencies. To type-check the starter in a fresh
project, install its React declarations:

```sh
npm install --save-dev --save-exact @types/react@18.3.31 @types/react-dom@18.3.7
```

To run the standalone example with the installed packages, copy either
`examples/vanilla/quick-start` or `examples/react/quick-start` from the SDK
source checkout. Keep its `index.html` and `src/` files and copy
`examples/shared/quick-start.ts`. Preserve those paths inside your project
and use your project's TypeScript configuration.

```sh
npx vite examples/vanilla/quick-start
# For React:
npx vite examples/react/quick-start
```

Commit `package.json` and `package-lock.json` together and use `npm ci` for
reproducible installs. You can also [run the starter from a source checkout](./index.md#build-from-a-source-checkout).
If you received a private handoff, use its starter files and
[matching tarballs](#install-a-supplied-preview-in-your-app).

Open the URL Vite prints. Click the Gateway → Orders edge and add Payments.
The existing relationship stays selected. To use your own data, edit
`examples/shared/quick-start.ts`. Keep the same public package imports in an
existing app.

To type-check and build from the new project's root:

```sh
npx tsc --noEmit --strict --module ESNext --moduleResolution Bundler \
  --target ES2022 examples/vanilla/quick-start/src/main.ts
npx vite build examples/vanilla/quick-start

# In the React project
npx tsc --noEmit --strict --module ESNext --moduleResolution Bundler \
  --target ES2022 --jsx react-jsx examples/react/quick-start/src/main.tsx
npx vite build examples/react/quick-start
```

## Install a supplied preview in your app

Ask for the tarballs you need from one revision and the URL or copy of the docs
built from that same revision. During the preview, `0.0.0` is shared by multiple
commits. Compare the artifact source commit with the docs build's revision. If you have only the
offline handoff, use its supplied revision and checksums; the assembled site’s
[revision page](../releases.md#identify-the-preview-you-are-using) is optional.
Keep the tarballs and your application's lockfile together. See [releases](../releases.md)
before replacing them with another set.

For the Vanilla tutorial, place these five tarballs in `graphspotlight-preview/`
relative to your app's `package.json`. Put exactly one tarball per package
there, all from the same revision. The globs below match workspace previews and
versioned alpha candidates. With npm, install the whole set in one
command so the unpacked GraphSpotlight dependencies can resolve to the same family:

```sh
npm install ./graphspotlight-preview/graphspotlight-core-*.tgz \
  ./graphspotlight-preview/graphspotlight-engine-*.tgz \
  ./graphspotlight-preview/graphspotlight-interactions-*.tgz \
  ./graphspotlight-preview/graphspotlight-layouts-*.tgz \
  ./graphspotlight-preview/graphspotlight-renderer-*.tgz
```

For React, include `./graphspotlight-preview/graphspotlight-react-*.tgz` in the same
command. The examples use React and React DOM 18. Keep these dependencies in
your application when using the React binding. Import from the regular
`@graphspotlight/…` package names. An `E404` for an unpublished GraphSpotlight dependency
usually means a required tarball is missing from the install or belongs to a
different package family. Inspect its packed `package/package.json` and retry
with the matching set.

## Lock a versioned React preview with npm

Use relative paths with the exact archive filenames and keep the tarballs next
to the app's lockfile. This example uses `0.1.0-alpha.0`. Replace all six
filenames together when adopting another candidate. A candidate's
`candidate.json` records the source revision and `SHA256SUMS` verifies its bytes.

Merge these entries into the application manifest:

```json
{
  "dependencies": {
    "@graphspotlight/core": "file:./graphspotlight-preview/graphspotlight-core-0.1.0-alpha.0.tgz",
    "@graphspotlight/engine": "file:./graphspotlight-preview/graphspotlight-engine-0.1.0-alpha.0.tgz",
    "@graphspotlight/interactions": "file:./graphspotlight-preview/graphspotlight-interactions-0.1.0-alpha.0.tgz",
    "@graphspotlight/layouts": "file:./graphspotlight-preview/graphspotlight-layouts-0.1.0-alpha.0.tgz",
    "@graphspotlight/react": "file:./graphspotlight-preview/graphspotlight-react-0.1.0-alpha.0.tgz",
    "@graphspotlight/renderer": "file:./graphspotlight-preview/graphspotlight-renderer-0.1.0-alpha.0.tgz"
  },
  "overrides": {
    "@graphspotlight/core": "$@graphspotlight/core",
    "@graphspotlight/engine": "$@graphspotlight/engine",
    "@graphspotlight/interactions": "$@graphspotlight/interactions",
    "@graphspotlight/layouts": "$@graphspotlight/layouts",
    "@graphspotlight/react": "$@graphspotlight/react",
    "@graphspotlight/renderer": "$@graphspotlight/renderer"
  }
}
```

Each `$` override reuses the spec from the root dependency and pins transitive
references to that same local file. Add matching entries for any optional
packages your app uses, including their SDK dependencies. The isolated React
19 editor also includes `@graphspotlight/editing`.

Generate the lock once with `npm install --package-lock-only`. Commit
`package.json` and `package-lock.json` together. Make the checksummed tarballs
available at the same relative paths in each checkout. Use `npm ci` for the
clean install and run the application's typecheck and production build there.
The installed React package README links to the candidate's source revision.

## Create the tarballs from an authorized checkout

Build once at the same revision as the docs, then use pnpm to replace
`workspace:` dependency ranges with the package versions as it packs:

```sh
pnpm install --frozen-lockfile
pnpm build
packs="$(mktemp -d)"
(
  for package in core engine interactions layouts renderer react; do
    (cd "packages/$package" && pnpm pack --pack-destination "$packs") || exit 1
  done
  git rev-parse HEAD > "$packs/revision.txt"
  printf '%s\n' "$packs"
)
```

The Sigma comparison also uses the `adapter-graphology` package. Pack it
from the same revision if you need that example.

Copy the tarballs and `revision.txt` from that directory. If packing fails,
resolve the error and create a fresh complete set before installing.

## Export a filtered service graph locally

The <a href="../../storybook/?path=/story/csv-export--export-tables" target="_self">Storybook CSV export example</a>
includes the copyable TypeScript fixture. For an editable Node.js project with
both matching SDK tarballs, see `examples/vanilla/local-csv-recipe/README.md`.
An authorized checkout can create and check the archive with:

```sh
node scripts/check-csv-export-consumer.mjs --export /tmp/local-csv-recipe.tgz
```

## Reproduce the repository checks

Run `pnpm consumer:first-graph:check` to install the same React and Vanilla
starter sources into isolated npm consumers. The runner checks their installed
types, production builds and browser interaction.

From the repository root, with the documented Node.js 22.13+ and pnpm 11.7.0 toolchain and an
installed Playwright Chromium:

```sh
pnpm install --frozen-lockfile
node scripts/artifact-check.mjs /tmp/graphspotlight-node-pnpm.json
GRAPHORA_CONSUMER_PACKAGE_MANAGER=npm node scripts/artifact-check.mjs /tmp/graphspotlight-node-npm.json
node scripts/consumer-browser-check.mjs /tmp/graphspotlight-consumer-matrix both
```

Use a fresh output directory for each browser attempt; the command refuses to
reuse an existing directory. Select `npm` or `pnpm` instead of `both` for a narrow
rerun. Run builds/checks serially in a checkout whose source stays unchanged.
See the browser runner for its supported host platforms. The first-graph
check separately supports macOS and Linux on x64 and ARM64.

The Node check exercises all package roots, real force/incremental/stable layout
and diagnostics calls, installed strict NodeNext declarations, immutable input,
custom application layout authoring, and a React server host. Its report states
exactly which APIs were exercised. Its default declaration libraries include DOM;
this is not a claim of DOM-free declarations for every package.

The browser matrix builds separate `/` and `/consumer/` variants, each with a
Vanilla and thin React entry. Each uses the default module-Worker force layout,
real finite Engine positions, painted Canvas, CSS, a separate SVG asset and
explicit teardown. Two additional React development builds exercise StrictMode
effect replay at both base paths, giving six browser cases per installer.
Source code has no workspace aliases. Only the required five
GraphSpotlight roots, React and test/build tools are direct dependencies; the declared
interactions package installs transitively. An unrelated CSV adapter must remain
unresolvable. File overrides provide exact local transitive tarballs instead of
masking missing package declarations with every library at the project root.

Inspect each installer's copied `consumer-package.json` and lockfile, preparation,
strict recipe SSR result, matrix, PNGs and artifact hashes. Reports distinguish
available tarballs from actually installed/direct packages. The installer/version,
source revision and dirty flag are recorded. Both npm and pnpm consumer installs
are offline, with install scripts disabled. The fixture's named native esbuild
tool is npm-packed to preserve its executable mode; GraphSpotlight and normal upstream
JS/type tarballs keep the existing pnpm packaging path. No installed file is
chmodded, and the GraphSpotlight tarballs are unchanged by this tooling correction.

## Next.js client recipe

Copy the application-owned `GraphClient.tsx` and its `graph.ts` theme module into
your client code. Keep the directive before imports:

<<< ../../scripts/consumer-fixtures/GraphClient.tsx

A server parent passes serializable graph data and supplies a sized host:

```tsx
import { GraphClient } from './GraphClient'

export default function Page() {
  return (
    <section style={{ height: 360 }}>
      <GraphClient
        graph={{
          nodes: [{ id: 'gateway' }, { id: 'orders' }],
          edges: [{ id: 'go', source: 'gateway', target: 'orders' }]
        }}
      />
    </section>
  )
}
```

Refs and callbacks belong to a client parent; do not pass them across a server
boundary. The exact recipe is strict-typechecked, imported and rendered in a
fresh guarded Node process without DOM/Worker access, then mounted in the real
browser matrix. The layout is created inside an effect, with cleanup owning
that exact instance; StrictMode replay creates a fresh layout rather than
reusing a disposed transport. The server output is the accessible host; Canvas and Worker
start on the client. This checks the recipe's API and server/client behavior,
not a particular Next.js build/version. The Next.js [client directive](https://nextjs.org/docs/app/api-reference/directives/use-client)
and [server/client component guide](https://nextjs.org/docs/app/getting-started/server-and-client-components)
explain the boundary and serializable props.

## Assets, base paths and CSP

The fixture's CSS is application-owned. Give the host a real height; GraphSpotlight
fills that host. Preserve all emitted module Worker/chunk, CSS and image files
when moving a built app. The explicit Vite base must agree with its deployed
prefix. The `/consumer/` case verifies this using an actual separately built
app, not a URL rewrite over the root build.

The local fixture sends this CSP and rejects external browser requests:

```text
default-src 'none'; script-src 'self'; worker-src 'self';
style-src 'self' 'unsafe-inline'; img-src 'self' data:;
connect-src 'self'; base-uri 'none'; object-src 'none'
```

`worker-src 'self'` allows the shipped same-origin module Worker. The style rule
allows React/renderer sizing; no `unsafe-eval` or blob Worker is required by this
fixture. Adjust application policy for deliberately added external providers;
this test does not establish arbitrary provider/CSP compatibility.

## Evidence and failures

The dated consumer evidence manifest
records accepted runs and earlier failures with their exact scope. A failed
preparation/build does not count as a passed browser case. The native executable
mode comparison preserves original bytes/SHA256; the broad npm-pack experiment
and its isolated type-package failure remain separate from final consumer runs.
Registry ownership, publication, physical devices and performance acceptance are
separate work. Yarn is optional and has not been tested by this matrix.
