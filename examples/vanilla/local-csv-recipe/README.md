# Export the visible service dependencies

A synthetic service graph has a Gateway, an Orders service, and an Archive.
Keep both parallel Gateway–Orders dependencies when you hide the Archive.
The export checks the result by importing both CSV tables through the public SDK.

## Run the local archive

Use Node.js 22.18+ on the 22.x line, or Node.js 24+, with npm. From a directory containing the supplied
`local-csv-recipe.tgz`, run:

```sh
tar -xzf local-csv-recipe.tgz
cd local-csv-recipe
npm ci --offline --ignore-scripts --no-audit --no-fund
node export.mjs visible visible-export
```

Open `visible-export/nodes.csv` and `visible-export/edges.csv` as text.
Expect two nodes and two distinct parallel edges. Run
`node export.mjs source full-export` to include the Archive and its backup
edge (three nodes and three edges). Supply a new directory for each export.
Spreadsheet mode prefixes the formula-like Orders label with an apostrophe.

To try a local edit, change the Gateway label to “Ingress” in the synthetic
fixture in `csv-export.ts`, run `node export.mjs visible edited-export`, and
compare the two node tables. The edge IDs and endpoints should stay the same.

## Reproduce the archive from the SDK checkout

With the repository dependencies installed, run the command below from the
checkout root, specifying a new archive path. The packed consumer check builds
the SDK pair, installs the tarballs in isolation, and checks the Storybook
recipe. The export includes the same copyable TypeScript, the two package
archives, the offline npm lockfile, the MIT license, and the SDK source commit
in `revision.txt`. The pnpm and npm commands run locally.

```sh
node scripts/check-csv-export-consumer.mjs --export /tmp/local-csv-recipe.tgz
```

The SDK package versions and integrity hashes can be inspected in
`package-lock.json`. The synthetic comparison is tracked in issue #239.

## Synthetic comparison for #239

With the existing Storybook export (#170, catalog #133), you can download
both CSV tables directly. To **edit the recipe locally**, the comparison
started in an empty directory with Node.js 22.23.5, npm 11.19.1, and the same
two SDK tarballs (both version `0.0.0`, SDK base `e75d1389`).

| Path             | Actions through the first local CSV export                                                                                                      | Three runs, seconds   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Storybook source | Save the copied recipe, place the two tarballs, provide a package manifest, provide a file-writing entry point, install offline, run the export | 1.683 / 2.302 / 2.190 |
| Local project    | Extract the archive, install offline from its lockfile, run the export                                                                          | 2.403 / 2.098 / 2.293 |

Each run used a new directory and an empty npm cache. Both paths used the
same recipe bytes from the Storybook **Copy code** button, public SDK packages
and entry-point logic. The harness staged a prepared manifest and entry point
for the copy path. Timings cover file setup through the first export. Clipboard
interaction, authoring time and archive production were outside the timer.
Both paths reproduced the Storybook downloads byte for byte. Changing Gateway
to Ingress changed only the node table in both.

Keep the local archive as an optional tutorial for editing. It removes two
files the consumer otherwise supplies and makes the SDK pair explicit. The
sample establishes the setup difference. The machine times were similar and
the exercise included no participants.
