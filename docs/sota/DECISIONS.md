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

## 2026-12-27: Vorgaben aus A6 und Ziele nach der Baseline

Die Vorgaben aus A6 gelten unverändert: Anzeige bis 100.000 Knoten und 200.000 Kanten, Bearbeitung bis 10.000 Knoten, öffentliche API bleibt kompatibel, WebGL2 als Basis.

Die Baseline steht in [S0.md](reports/S0.md). Sie bestätigt die Ziele aus dem Plan mit diesen Anpassungen:

- **Bildraten:** Die Cloud-Maschine hat keine Grafikkarte. Bis zu einer Messung auf echtem Gerät zählt die Skriptzeit je Bild: unter 16,7 ms beim Schwenken und Zoomen, unter 50 ms bei Hover und Auswahl.
- **Labels (S3):** Überlappungen sind schon bei null. S3 misst sich an Lesbarkeit, Schriftsystemen und der Zeit je Bild mit vielen sichtbaren Labels.
- **Kräftebasierte Layouts und Bäume (S4):** Sie liegen gleichauf oder vor den Vergleichen. Der Hebel lag beim hierarchischen Layout.
- **Stabilität (S6):** Eine kleine Änderung soll die übrigen Knoten im Mittel um weniger als eine Kantenlänge verschieben, ohne Überlappungen und mit höchstens 20 % mehr Kreuzungen als ein frisches Layout.
- **Downloadgröße:** Die Grenzen in `scripts/bundle-size.mjs` bleiben, wie sie sind. Neue Funktionen laden bei Bedarf nach.

## 2026-12-27: Eigene Linien an gemeinsamen Knoten bleiben eine Option

Der Router bekommt mit S5 die Einstellung `ends: 'separate'`: Jede Kante hat dann auch am Knoten ihre eigene Linie. Sie ist nicht voreingestellt, weil sie bestehende Bilder ändert, bis zu 40 % mehr Zeit kostet und gemeinsame Linien am Knoten oft gewollt sind. Vor einem Release lässt sich das noch umstellen.
