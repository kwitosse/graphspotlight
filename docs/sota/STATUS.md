# Status

Maßgebliche Quelle für den Plan in [PLAN.md](PLAN.md). Entscheidungen stehen in [DECISIONS.md](DECISIONS.md), Berichte in [reports](reports).

Letzte Änderung: 2026-12-27

| Session                              | Zustand | Branch                    | Issue | PRs          | Leitmetrik                                                                   | Nächster Schritt                                        |
| ------------------------------------ | ------- | ------------------------- | ----- | ------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------- |
| S0 Baseline und Benchmark-Suite      | läuft   | `research/s0-baseline`    | #518  | #538 gemergt |                                                                              | Baseline-Bericht nach dem vollen Messlauf               |
| S1 Datenmodell und Kern-API          | läuft   | `feature/s1-core`         | #519  | #537 offen   | Einzeländerung bei 100.000 Knoten: 255 bis 155.728 µs auf 2 bis 25 µs        | Messung in der CI, dann Merge                           |
| S2 Rendering-Engine                  | läuft   | `feature/s2-rendering`    | #520  |              |                                                                              | Eigener Thread arbeitet daran                           |
| S3 Text und Labels                   | offen   | `feature/s3-labels`       | #521  |              |                                                                              |                                                         |
| S4 Layout-Algorithmen                | läuft   | `feature/s4-layout`       | #522  |              | Hierarchisch mit 1.000 Knoten: 605 auf 125 ms                                | Weitere Hebel, PR nach dem Merge der Layout-PRs in main |
| S5 Kantenführung (Edge Routing)      | offen   | `feature/s5-routing`      | #523  |              |                                                                              |                                                         |
| S6 Stabiles Layout mit Constraints   | offen   | `feature/s6-stability`    | #524  |              |                                                                              |                                                         |
| S7 Komplexität und Navigation        | offen   | `feature/s7-navigation`   | #525  |              |                                                                              |                                                         |
| S8 Interaktion und Editing           | offen   | `feature/s8-interaction`  | #526  |              |                                                                              |                                                         |
| S9 Graph-Analyse                     | läuft   | `feature/s9-analysis`     | #527  | #540 offen   | Wiederholter Weg bei 10.000 Knoten: 7,9 auf 0,1 ms, PageRank 22,7 auf 5,3 ms | Prüfung, dann Merge                                     |
| S10 Styling und Erweiterbarkeit      | offen   | `feature/s10-styling`     | #528  |              |                                                                              |                                                         |
| S11 Barrierefreiheit und Export      | offen   | `feature/s11-a11y-export` | #529  |              |                                                                              |                                                         |
| S12 Developer Experience und Release | offen   | `feature/s12-dx`          | #530  |              |                                                                              |                                                         |
