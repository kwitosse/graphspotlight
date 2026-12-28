# Gesamtbericht: Plan S0 bis S12

## Ergebnis

Alle dreizehn Sessions sind abgeschlossen und auf `feature/sota-integration` gemergt. Sechs haben ihre Abnahme erreicht (S0, S1, S2, S4, S5, S9), bei S2 ohne die Bildrate mit Grafikkarte. Sieben haben sie teilweise erreicht (S3, S6, S7, S8, S10, S11, S12). Was fehlt, steht unten bei [Offene Punkte](#offene-punkte).

**Ob die Library "State of the Art" ist, lässt sich nur zum Teil belegen.** Vorn liegt sie beim Laden ab 10.000 Knoten, bei PageRank und Zusammenhang, bei der Rechenzeit großer hierarchischer und organischer Layouts und in Canvas gegenüber Cytoscape.js und G6. Eine andere Library liegt vorn bei einzelnen Änderungen am Datenmodell und bei der Gruppensuche (graphology), beim Zoomen in WebGL (Sigma.js), bei kleinen organischen Layouts (ForceAtlas2) und bei der Zahl der Kreuzungen (Graphviz, G6). Kommerzielle Libraries sind nicht gemessen, Bildraten mit Grafikkarte auch nicht.

## Vorher, nachher und Referenz

Kleiner ist besser. "Vorher" ist der Stand vor S1. Alle Zeiten stammen von einer Cloud-Maschine mit 4 Kernen ohne Grafikkarte. Zeiten im Browser schwanken dort um bis zu 25 %.

| Bereich | Messung                                             |             Vorher |        Nachher | Referenz                       |
| ------- | --------------------------------------------------- | -----------------: | -------------: | ------------------------------ |
| S1      | Laden, 100.000 Knoten                               |             228 ms |         218 ms | graphology 613 ms              |
| S1      | Speicher, 100.000 Knoten                            |              68 MB |          69 MB | graphology 97 MB               |
| S1      | Knoten verschieben, 100.000 Knoten                  |             326 µs |         2,5 µs | graphology 0,5 µs              |
| S1      | Knoten löschen, 100.000 Knoten                      |             155 ms |       0,022 ms | graphology 0,011 ms            |
| S1      | Laden, 1 Mio. Knoten                                | über dem Zeitlimit |          4,0 s | graphology 9,2 s               |
| S2      | Canvas, Hover, 10.000 Knoten, Skriptzeit            |            27,1 ms |         3,7 ms | Cytoscape 250 ms, Ziel 16,7 ms |
| S2      | Canvas, Hover, 10.000 Knoten, Bildabstand p95       |             117 ms |        16,7 ms | Ziel 16,7 ms                   |
| S2      | WebGL, Schwenken, 1.000 Knoten, Skriptzeit          |            0,28 ms |        0,26 ms | Sigma 0,45 ms                  |
| S2      | WebGL, Zoom, 1.000 Knoten, Skriptzeit               |            0,70 ms |        0,57 ms | Sigma 0,45 ms                  |
| S2      | WebGL, Hover, 1.000 Knoten, Skriptzeit              |            1,12 ms |        0,43 ms | Sigma 0,61 ms                  |
| S3      | Überlappende Labels, fünf Zoomstufen                |                  0 |              0 | 0                              |
| S3      | WebGL, 10.000 sichtbare Labels, Skriptzeit *        |         etwa 67 ms |    9 bis 11 ms | Ziel 16,7 ms                   |
| S3      | Canvas, 10.000 sichtbare Labels, Skriptzeit *       |         etwa 84 ms |   63 bis 78 ms | Ziel 16,7 ms                   |
| S4      | Hierarchisch, 1.000 Knoten, Rechenzeit              |             390 ms |         167 ms | Graphviz 237 ms, ELK 600 ms    |
| S4      | Hierarchisch, Qualitätsindex über acht Graphen      |               1,10 |           1,00 | Graphviz 0,68, ELK 1,65        |
| S4      | Automatisches Layout, 100.000 Knoten, Rechenzeit    |      3,0 bis 3,9 s |  2,6 bis 2,9 s | Ziel 5 s                       |
| S4      | Hierarchisch, 1.000 Knoten, Fläche je Knoten        |               25,5 |            7,6 | Graphviz 7,6                   |
| S4      | Hierarchisch, 1.000 Knoten, Kreuzungen              |              1.106 |          1.095 | Graphviz 1.000, ELK 1.610      |
| S4      | Hierarchisch, Hono-Importe, Kreuzungen              |              3.938 |          3.685 | Graphviz 2.856, ELK 5.793      |
| S4      | Hierarchisch, 1.000 Knoten, längste Blockierung *   |             366 ms | 8 ms im Worker | Ziel 50 ms                     |
| S5      | Kanten durch fremde Knoten, Dateien dieses Repos *  |              1.337 |              0 | Ziel 0                         |
| S5      | Kanten durch fremde Knoten, Hono-Importe *          |                219 |              0 | Ziel 0                         |
| S6      | Mittlere Bewegung, automatisch, 1.000 Knoten        |        4,43 Kanten |    0,09 Kanten | Ziel unter 1                   |
| S6      | Mittlere Bewegung, automatisch, 5.000 Knoten        |        27,3 Kanten |    0,14 Kanten | Ziel unter 1                   |
| S6      | Stress gegen frisches Layout, 5.000 Knoten          |               0,89 |           3,19 | höchstens 1,2                  |
| S7      | Fünf Suchaufgaben, 100.000 Knoten, Wartezeit *      |             47,8 s |          5,0 s | keine                          |
| S7      | Fünf Suchaufgaben, 100.000 Knoten, Schritte *       |          24 bis 26 |             14 | keine                          |
| S8      | Rechenzeit je Eingabe, p95, Canvas, 10.000 Knoten * |        bis 25,6 ms |    bis 13,1 ms | Ziel 50 ms bis zum Bild        |
| S9      | Kürzester Weg, 100.000 Knoten, wiederholt           |             154 ms |        0,08 ms | graphology 0,02 ms             |
| S9      | PageRank, 100.000 Knoten                            |             355 ms |         121 ms | graphology 184 ms              |
| S9      | Zusammenhang, 100.000 Knoten                        |             185 ms |          10 ms | graphology 257 ms              |
| S9      | Gruppen, 100.000 Knoten                             |             487 ms |         377 ms | graphology 218 ms              |
| S10     | Ein Knoten geändert, mit Stilregeln, Canvas *       |             123 ms |          14 ms | Ziel 16,7 ms                   |
| S10     | Darüberfahren mit HTML-Karten *                     |             107 ms |          32 ms | Ziel 16,7 ms                   |
| S11     | Größte Abweichung zwischen Export und Bildschirm *  |             2,18 % |         1,03 % | Grenze 1,5 %                   |
| S11     | Tastendrücke zum Nachbarn, 10.000 Knoten *          |                 67 |              2 | keine                          |
| S12     | Wartezeit bis zum ersten Graphen, React *           |             11,0 s |         10,8 s | keine                          |
| S12     | Erster Download von `Graph`                         |             186 KB |         193 KB | eigene Grenze 193,5 KB         |

Die Zeilen mit * stehen nicht mit beiden Werten in den zwei vollen Messläufen. Ihre Werte, mindestens "vorher", stammen aus dem Bericht der jeweiligen Session.

Die Maschine war beim zweiten Lauf weniger belastet: Auch die anderen Libraries sind darin meist 10 bis 25 % schneller. Unterschiede in dieser Größe sind deshalb kein Verdienst des Plans.

### Was schlechter wurde

- **Stress nach vielen Änderungen:** Beim automatischen Layout steigt er gegenüber einem frischen Bild von 1,07 auf 2,76 (1.000 Knoten) und von 0,89 auf 3,19 (5.000 Knoten). Das ist der Preis für die Ruhe.
- **Rechenzeit der Kantenführung:** Der Lauf zeigt das 2- bis 12-Fache der Baseline, etwa 9 auf 110 ms bei den Hono-Importen. Der Vergleich ist nicht fair, denn die Baseline maß spätere Läufe desselben Routers. Erster Lauf gegen ersten Lauf steht in [S5](S5.md): meist schneller, bei den Dateien dieses Repos 204 auf 946 ms, weil der alte Router nach einem Teil der Kanten aufgab.
- **Knicke:** Bei den Hono-Importen steigen sie im hierarchischen Layout von 0,73 auf 0,97 je Kante.
- **Kreuzungen mit `keepOrder`:** Bei dag-500 steigt der Wert gegenüber einem frischen Bild von 1,70 auf 1,90, bei den Hono-Importen sinkt er von 1,65 auf 1,45.
- **Größe:** `Graph` lädt zu Beginn 6,5 KB mehr, `SlimGraph` 6,2 KB mehr. Ganze Pakete wachsen um 5 bis 29 %, am meisten `interactions` von 64 auf 82 KB. Das meiste davon lädt erst bei Bedarf.

## Runde 2

Nach dem Plan ging es darum, die Rückstände zu anderen Libraries zu schließen. Fünf Pull Requests sind dazu auf `main` oder auf dem Weg dorthin: [602](https://github.com/kwitosse/graphspotlight/pull/602), [610](https://github.com/kwitosse/graphspotlight/pull/610), [611](https://github.com/kwitosse/graphspotlight/pull/611), [612](https://github.com/kwitosse/graphspotlight/pull/612) und der mit diesem Abschnitt. "Runde 1" ist der Stand der Tabelle oben. Besser heißt: um mehr als ein Zehntel.

| Vergleich mit der jeweils besten anderen Library | Runde 1: vorn, gleichauf, hinten | Runde 2: vorn, gleichauf, hinten |
| ------------------------------------------------ | -------------------------------: | -------------------------------: |
| Hierarchisches Layout, Kreuzungen (8 Graphen)    |                          0, 2, 6 |                          2, 5, 1 |
| Hierarchisches Layout, Zeit (8 Graphen)          |                          4, 1, 3 |                          2, 0, 6 |
| Organisches Layout, Kreuzungen (21 Graphen)      |                         2, 5, 14 |                          7, 8, 6 |
| Organisches Layout, Zeit (21 Graphen)            |                        11, 0, 10 |                        10, 0, 11 |
| Analyse, Zeit (13 Fälle)                         |                          7, 0, 6 |                          7, 2, 4 |

| Messung                                               | Runde 1 | Runde 2 | Referenz               |
| ----------------------------------------------------- | ------: | ------: | ---------------------- |
| Hierarchisch, 1.000 Knoten, Kreuzungen                |   1.095 |     775 | Graphviz 1.000         |
| Hierarchisch, Hono-Importe, Kreuzungen                |   3.685 |   2.840 | Graphviz 2.856         |
| Hierarchisch, 1.000 Knoten, Rechenzeit                |  167 ms |  292 ms | Graphviz 247 ms        |
| Standardlayout, geschichtet, 1.000 Knoten, Kreuzungen |   1.016 |     643 | Graphviz 1.050         |
| Standardlayout, Baum, 1.000 Knoten, Kreuzungen        |   2.121 |     146 | G6 41, ForceAtlas2 208 |
| Standardlayout, Gruppen, 1.000 Knoten, Kreuzungen     |   3.139 |   1.696 | G6 1.726               |
| Gruppensuche, 100.000 Knoten                          |  377 ms |  208 ms | graphology 224 ms      |
| Gruppensuche, 10.000 Knoten                           | 95,7 ms | 27,0 ms | graphology 28,3 ms     |

**Die Maschine war in Runde 2 langsamer**, je nach Bereich 3 bis 23 % auch bei den anderen Libraries. Zeiten beider Läufe lassen sich deshalb nicht direkt vergleichen, Kreuzungen schon.

### Was es kostet

- **Hierarchisches Layout:** Es rechnet länger, im Median um etwa 60 % nach Abzug der langsameren Maschine. Graphviz ist jetzt in 6 von 8 Fällen schneller, vorher in 3.
- **Standardlayout:** Direkt gegeneinander gemessen dauert es meist 7 bis 23 % länger, bei vielen getrennten Teilen 35 bis 79 %. Ein großer Baum ist 10 % schneller. Ein Baum mit 100 Knoten braucht 2,5-mal so viel Fläche, Bilder mit Gruppen bis zu 64 % mehr, ein Baum mit 1.000 Knoten dagegen 62 % weniger.
- **`keepOrder`:** Nach 100 Änderungen hat dag-500 3,4-mal so viele Kreuzungen wie ein frisches Bild, vorher 1,9-mal. Frische Bilder sind besser geworden, die beibehaltene Reihenfolge profitiert davon nicht.

### Beim Messen gefunden

Im Graphen dieses Repos fand eine von 1.356 Kanten keinen Weg mehr und lief durch sechs Knoten. Eine Suche durfte nur 40.000 Gitterpunkte nutzen, zu wenig für ein ganzes Bild mit mehr als etwa 100 Knoten. Die Grenze liegt jetzt bei 160.000, und wieder läuft keine Kante durch fremde Knoten.

### Untersucht und verworfen

Die Ordnung nach vielen Änderungen sollte besser werden. Ein Entwurf brachte über sechs Messreihen nur 9 % weniger Stress für 16 bis 20 % mehr Bewegung. Näheres steht in [S6](S6.md).

## Bereiche

| Session                           | Status    | Ergebnis in einem Satz                                                                                                  |
| --------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| [S0 Messung](S0.md)               | fertig    | Ein Befehl misst zehn Bereiche gegen neun andere Libraries, und jeder Pull Request wird verglichen                      |
| [S1 Datenmodell](S1.md)           | fertig    | Einzelne Änderungen kosten Mikrosekunden statt bis zu 155 ms                                                            |
| [S2 Zeichnen](S2.md)              | fertig    | Zoom, Hover und Ziehen brauchen bei 100.000 Knoten 0,7 bis 2,5 ms Skriptzeit                                            |
| [S3 Labels](S3.md)                | teilweise | Namen bleiben beim Zoomen und Verschieben ruhig, 10.000 Labels sind in WebGL schnell, in Canvas nicht                   |
| [S4 Layout](S4.md)                | fertig    | Hierarchische Bilder sind dreimal so kompakt und entstehen auf Wunsch im Worker                                         |
| [S5 Kanten](S5.md)                | fertig    | Kanten gehen um fremde Knoten herum                                                                                     |
| [S6 Stabilität](S6.md)            | teilweise | Kleine Änderungen lassen das Bild stehen, nach 100 Änderungen steht es aber weiter vom Ideal entfernt                   |
| [S7 Navigation](S7.md)            | teilweise | 100.000 Knoten öffnen als lesbare Übersicht, fünf Aufgaben brauchen 5,5 statt 47,8 s                                    |
| [S8 Interaktion](S8.md)           | teilweise | Hilfslinien, Raster, Tasten, Undo nach Layouts und umschaltbare Werkzeuge                                               |
| [S9 Analyse](S9.md)               | fertig    | PageRank und Zusammenhang sind schneller als graphology, die Gruppensuche nicht                                         |
| [S10 Styling](S10.md)             | teilweise | Datenänderungen mit Stilregeln sind 9- bis 20-mal schneller, viele eigene Zeichnungen bleiben langsam                   |
| [S11 Zugang und Export](S11.md)   | teilweise | Verbindungen folgen mit zwei Tastendrücken, Exporte weichen höchstens 1,03 % vom Bildschirm ab, PDF mit mehreren Seiten |
| [S12 Entwicklererfahrung](S12.md) | teilweise | Anleitung und Starter für jedes Framework, verständliche Fehlermeldungen, gleiche Optionen überall                      |

## Was Nutzer bemerken

- In vollen Bildern erscheinen 16 bis 20 % weniger Namen. Dafür verschwinden sie beim Zoomen nicht mehr und kommen nicht wieder.
- Hierarchische Layouts sehen anders aus als bisher, meist schmaler und mit kürzeren Kanten.
- Der Knopf einer geschlossenen Gruppe zeigt unter einem Filter, wie viele Knoten passen, zum Beispiel `+12/340`.
- Ab 1.000 eigenen Zeichnungen bewegt sich beim Verschieben das letzte Bild. In Ruhe wird neu gezeichnet.
- Exporte zeigen auch herausgezoomt alle Details und dauern dadurch länger.
- Alt mit Pfeiltaste folgt den Kanten, Umschalt mit Pfeiltaste bewegt die Auswahl.
- Ein fehlendes `graph` in einer Komponente führt nicht mehr zu einem Fehler.

Öffentliche Imports, gespeicherte Ansichten und Kennungen sind unverändert. Neue Abhängigkeiten der Pakete gibt es nicht. Die Grenzen für die Downloadgröße sind unverändert und eingehalten.

## Offene Punkte

### Braucht einen Menschen

1. Bildraten mit Grafikkarte auf einem ruhigen Mac messen ([#545](https://github.com/kwitosse/graphspotlight/issues/545)). Davon hängen Aussagen in S2, S3, S8 und S10 ab.
2. Prüfung mit VoiceOver und NVDA ([#545](https://github.com/kwitosse/graphspotlight/issues/545)).
3. Test mit fünf Personen, die GraphSpotlight nicht kennen (S12), und die fünf Aufgaben aus S7 mit Menschen.
4. Entscheidung, ob libavoid (LGPL) als Referenz oder Option in Frage kommt ([#545](https://github.com/kwitosse/graphspotlight/issues/545)). Der Plan erlaubt nur MIT, BSD, ISC und Apache-2.0.
5. Freigabe für npm und Website. Die neuen Seiten sind bis dahin für Suchmaschinen gesperrt.

### Technisch, nach Nutzen geordnet

1. **Stress nach vielen Änderungen (S6):** Nach 100 kleinen Änderungen liegt er beim 2,3- bis 3,4-Fachen eines frischen Layouts. Weit entfernte Teile stehen dann nicht mehr passend.
2. **Blockierungen über 50 ms:** `createOverviewGroups` mit 0,5 bis 1,3 s und das Öffnen von Gruppen mit bis zu 0,6 s bei 100.000 Knoten (S7), hierarchisches Layout ohne Worker (S4).
3. **Canvas mit sehr viel Inhalt:** 10.000 Labels brauchen 63 bis 78 ms (S3), 10.000 eigene Zeichnungen 130 bis 480 ms (S10).
4. **WebGL ohne eigene Formen und Icons:** Icons, Bilder und Abzeichen liegen auf einer Canvas-Ebene, eigene Formen und Linien gibt es dort nicht (S2, S10).
5. **Hierarchisches Layout mit offenen Gruppen** läuft weiter über Dagre und profitiert nicht (S4). Der Router umgeht keine Rahmen offener Gruppen (S5).
6. **Rechenzeit des hierarchischen Layouts:** Seit Runde 2 kreuzen sich kaum mehr Kanten als bei Graphviz oder weniger, dafür ist Graphviz meist schneller (S4). Bei der Kantenführung kreuzt ELK in geschichteten Graphen seltener (S5).
7. **Ziehen mit neuer Kantenführung:** 17 bis 25 ms statt der angestrebten 16 ms im Graphen dieses Repos (S5).
8. **Gruppensuche:** Bei 1.000 Knoten langsamer als graphology (11 gegen 2,5 ms), ab 10.000 Knoten seit Runde 2 gleich schnell bei etwas besserem Gütewert (S9).
9. **Tastatur:** Die Griffe des Editors lassen sich nur mit dem Zeiger bedienen (S11).
10. **Fehlende Funktionen:** fertiges Teil für Pfade zwischen zwei Knoten, Verlauf der Erkundung, Linse (S7), Rich Text in Labels (S3), Kanten im 45-Grad-Winkel (S5), Größe ändern mit Hilfslinien (S8), WebGPU (S2).
11. **Auswahlrahmen:** In Runde 2 behoben. Der Code lädt, sobald eine App die Auswahl einschaltet, und der erste Zug mit dem Finger zählt. Auf einem echten Telefon ist das nicht geprüft.
12. **Echte Geräte** sind nicht geprüft. Firefox und Safari (WebKit) liefen erst im vollen Browserlauf vor dem Merge nach `main`, siehe [PR 600](https://github.com/kwitosse/graphspotlight/pull/600).

Weitere kleinere Punkte stehen im Abschnitt "Offen" jedes Berichts.

## Belegt

- Voller Messlauf nach allen Sessions: [`2026-12-27-final-cloud.json`](../../../benchmarks/sota/results/2026-12-27-final-cloud.json), Tabellen: [`2026-12-27-final-cloud.md`](../../../benchmarks/sota/results/2026-12-27-final-cloud.md). 316 Fälle, in sieben Teilen nacheinander auf demselben Stand gemessen. Vier Fälle überschritten 180 s: zwei unserer Zusatzlayouts mit 100.000 Knoten (`stress` und `force-atlas`) und Sigma.js ab 10.000 Knoten, weil eine Grafikkarte fehlt.
- Messlauf nach Runde 2: [`2026-12-28-round-2-cloud.json`](../../../benchmarks/sota/results/2026-12-28-round-2-cloud.json), Tabellen: [`2026-12-28-round-2-cloud.md`](../../../benchmarks/sota/results/2026-12-28-round-2-cloud.md). 316 Fälle auf dem Stand `0a841f185`. Die Kantenführung ist nach der Korrektur ihrer Suchgrenze noch einmal gemessen und in der Datei ersetzt. Fünf Fälle überschritten 180 s, diesmal auch unser WebGL-Fall mit 10.000 Knoten, wie schon im Lauf vor S1. Ohne Grafikkarte liegt er nah an dieser Grenze.
- Messlauf vorher: [`2026-12-27-baseline-cloud.json`](../../../benchmarks/sota/results/2026-12-27-baseline-cloud.json).
- 6.109 Tests bestehen auf dem gemessenen Stand `5914b024d`, dazu die Browser-Tests in der CI. Kein vorhandener Test wurde abgeschaltet, und die Grenzen der Downloadgröße sind unverändert. Tests, die altes Verhalten festhielten, sind mit Begründung im jeweiligen Pull Request angepasst.
- Der Vergleich mit den anderen Libraries steht mit Methode, Versionen und Schwächen in [`docs/compare/benchmarks.md`](../../compare/benchmarks.md).
