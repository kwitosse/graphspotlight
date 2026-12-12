# Private site candidate

This optional local build supports the artifact review in #217 and the standalone
demo check in #21. The existing Vanilla Quick Start is the sole page. Its
synthetic service graph supports dependency inspection and adding Payments.
The full site assembly remains its own release surface.

Use a clean checkout with the pinned dependencies already in the pnpm store.

```sh
pnpm install --offline --frozen-lockfile
pnpm exec tsc -b packages/core packages/engine packages/interactions packages/layouts packages/renderer
node --test scripts/private-site-profile.test.mjs
node scripts/build-private-site-profile.mjs
node scripts/check-private-site-profile.mjs <printed-run-directory>
```

Use Playwright's Chromium or set `GRAPHSPOTLIGHT_PRIVATE_SITE_CHROMIUM` to a
local Chromium executable for the smoke. It starts a temporary loopback server,
verifies that both entry URLs and the three other resources match their
inventoried bytes and MIME types, and expects empty 404 responses for the denied
routes. These include Storybook, source files, archives, metadata and both
asset maps. Redirects fail the check.

At 1440 px with a keyboard and at 390 and 320 px with emulated touch, inspect
Gateway → Orders, add Payments and inspect both dependencies from Orders.
The smoke checks canvas changes, selection persistence, the active button,
the graph label, keyboard focus and unobscured controls at least 44 px tall.

The fresh run directory contains `site/` and a sibling `inventory.json`.
The sorted inventory records file paths, sizes and SHA-256 digests. Keep the
inventory private. The reviewed site tree contains the one HTML entry, its
local minified JavaScript and stylesheet, and the original MIT notice. Vite
builds from the existing demo and compiled graph packages. New emitted inputs,
files or links require review. When the starter HTML changes, review its new
markup before updating the pinned entry digest. Any rendered third-party module is rejected
until its inclusion and original notices are reviewed. The entry restricts
resources via a Content Security Policy. Automated coverage includes the known
inputs, scanned patterns and exercised browser flows. Review the
candidate's actual compiled bytes and preserve any required attribution.

This profile is private preparation. A release decision still requires the
exact source and artifact approval, host routing that returns 404 for missing
paths, security headers, and
hosted checks for the approved candidate. The smoke uses Chromium emulation.
Repo history, visibility, attachments, package tarballs and npm have separate
review and approval.
