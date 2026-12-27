# Entscheidungen

## 2026-12-27: Merge nach main

Der Plan sagt in A4, dass nur der Maintainer nach `main` merged. Der Maintainer hat das am selben Tag geändert: Der Orchestrator darf geprüfte Arbeit selbst mergen und muss nicht warten. Das gilt hier auch für den Sammel-PR nach `main`. npm-Pakete und die Website veröffentlicht weiter nur der Maintainer. Vor einem Merge nach `main` stimmt sich der Orchestrator mit der laufenden Release-Vorbereitung ab.

## 2026-12-27: Zuständigkeiten

Parallel laufen das Issue-Backlog (#481 bis #496) und das Release 0.1.0-alpha.7. Deren PRs (#509, #511, #513 bis #516) kommen über `main` in den Integrations-Branch. Arbeit an Layouts, Kantenführung, Labels und Interaktion beginnt erst danach.

| Session | Verzeichnisse                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------- |
| S0      | `benchmarks/sota`, `tests/visual`, `.github/workflows/benchmarks.yml`                                          |
| S1      | `packages/core`                                                                                                |
| S2      | `packages/renderer-webgl`, Zeichnen in `packages/renderer`                                                     |
| S3      | `packages/renderer/src/label-*`                                                                                |
| S4      | `packages/layouts` ohne Routing und Stabilität                                                                 |
| S5      | `packages/layouts/src/routing-*`, `obstacle-router*`                                                           |
| S6      | `packages/layouts/src/*incremental*`, `*stable*`, `local-insertion*`, `packages/engine/src/layout-*`           |
| S7      | `packages/engine/src` für Gruppen, Filter, Suche, Fokus                                                        |
| S8      | `packages/interactions`, `packages/editing`                                                                    |
| S9      | `packages/analytics`                                                                                           |
| S10     | `packages/renderer/src/styles*`, `themes*`, `packages/engine/src/extensions*`                                  |
| S11     | `packages/export-browser`, `packages/renderer/src/pdf`, `svg-export*`, Begleitliste in `packages/interactions` |
| S12     | `docs`, `packages/react`, `vue`, `svelte`, `angular`                                                           |
