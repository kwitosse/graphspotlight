---
title: 'Draw a Graph in One HTML File, Without a Build Step'
description: Load GraphSpotlight from a CDN with one import. A complete HTML file to copy, for CodePen, server-rendered pages and quick tests.
---

# A graph without a build step

One HTML file is enough, without npm and without a bundler. This suits a first try,
CodePen, and pages that Django, Rails or PHP render on a server.

## Copy this file

Save it as `graph.html` and open it in a browser.

<<< ../../examples/without-build/index.html

You see five services with arrows. Click one and its name appears below the graph.
Put your own records into `nodes` and `edges`. If the graph stays blank, look into
the browser console and check that the element has a height.

## What the file contains

`graphspotlight.js` has all exports of the packages `core`, `engine`, `renderer`,
`layouts`, `interactions` and `analytics`. So every TypeScript example in these docs
works when you import from this one address instead of the single packages.

The file is about 0.7 MB when compressed, because it contains every layout and tool. An app with
[a build step](./vanilla.md) loads only what it uses, which is about a quarter of
that. Use the npm packages there, and do not mix them with this file on one page.

## Use one version

The address above always gives the newest version. For a page that others use, name
the version, so that an update cannot change it. Put it after the package name, like
`@graphspotlight/standalone@VERSION/dist/graphspotlight.js`.

You can also host the file yourself. Download it, put it next to your page and
import `./graphspotlight.js`. A page with modules needs a web server for its own
files, so opening it with a double click works only with the CDN address.

## Large graphs

A layout in a worker keeps the page responsive while a large graph is arranged. It
works from a CDN too:

```js
import { createBrowserWorkerHierarchicalLayout } from 'https://cdn.jsdelivr.net/npm/@graphspotlight/standalone/dist/graphspotlight.js'

const layout = createBrowserWorkerHierarchicalLayout()
```

If your page sets a Content-Security-Policy, allow the CDN in `script-src` and add
`worker-src blob:`. Browsers do not start a worker from another address, so
GraphSpotlight starts a small local one that loads the file. You do not need
`blob:` when you host the file yourself.
