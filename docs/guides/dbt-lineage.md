---
title: Open a dbt Manifest as a Lineage Graph
description: Open your dbt manifest.json in the browser and see what depends on a model, which tests failed and what is slow. With React source code.
---

# Open a dbt project as a lineage graph

This React example opens the `manifest.json` of a dbt project. It shows what a
model is built from, what breaks if you change it, and what failed in the last run.

[Open the lineage explorer](../../react/dbt-lineage/index.html) or
[view its source](../../source/examples/react/dbt-lineage/src/lineage-graph.tsx.html).

It starts with a small sample project from dbt Labs with additions of ours. One
test fails there on purpose.

## Use your own project

1. Run `dbt build`. `dbt parse` is enough if you only need the lineage.
2. Choose **Open manifest.json** and pick `manifest.json` from the `target` folder.
   Select `run_results.json` in the same step to see failed and slow models.

The files stay in your browser. The page sends no requests with their content.

A project with more than 150 items starts with the most connected one and its
direct neighbors. Search for a model to move there, and choose how many steps to
show around it. The page draws at most 300 items at once, because arranging more
takes seconds and nobody could read them.

## What it shows

| In the manifest                          | In the graph                                           |
| ---------------------------------------- | ------------------------------------------------------ |
| Sources, seeds, models, snapshots        | One card each                                          |
| Semantic models, metrics, saved queries  | One card each                                          |
| Exposures                                | One card, with its owner                               |
| Tests                                    | No card. A failed test marks the model that it checks. |
| `parent_map`, or `depends_on` without it | The connections                                        |
| `description`, `config`, `meta.owner`    | Details of the selected item                           |

- **Columns are matched by name.** Turn on **Columns** to list the columns that
  your YAML files describe, and click one to follow it. The manifest does not say
  which column comes from which. The page connects columns with the same name in two
  dependent models, so a renamed column has no line, and a line is no proof.
- **Unit tests are missing.** A failed one shows only through the models that dbt
  skips.
- `run_results.json` describes the last command only. After `dbt test` it has no
  run times of models. The page rejects the file of commands such as
  `dbt docs generate`, which report success without building anything.

## How it works

| File                                                                                      | What it does                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [`manifest.ts`](../../source/examples/react/dbt-lineage/src/manifest.ts)                  | Reads both files, follows the lineage, finds names      |
| [`lineage-graph.tsx`](../../source/examples/react/dbt-lineage/src/lineage-graph.tsx.html) | Draws the cards and highlights a lineage                |
| [`panel.tsx`](../../source/examples/react/dbt-lineage/src/panel.tsx)                      | Shows the project and the selected item as text         |
| [`search.tsx`](../../source/examples/react/dbt-lineage/src/search.tsx)                    | The search field                                        |
| [`app.tsx`](../../source/examples/react/dbt-lineage/src/app.tsx)                          | Opens files and decides which part of the graph to show |

`manifest.ts` uses no GraphSpotlight code, so you can also run it on a server.

To build a lineage page for your own data portal step by step, with your owners
and costs next to it, follow the tutorial
[Build a lineage view from your dbt manifest](../../blog/dbt-lineage-graph/index.html).

Checked with files from dbt Core 1.12, manifest schema v12. Files from dbt 2 were
not tested.
