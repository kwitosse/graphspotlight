# Lokaler Nachweis zu #18

Dieser Vergleich verwendet die acht lokalen Archive des bereits getrennt installierten Consumers unter `../gpu-verification/consumer`, Revision `b4529b1f08389f9f45e58a4dc8c540b704ed1a6d`. Vor dem Browser prüft der Runner die gepinnte Herkunftsdatei, die SHA-256-Digests der Archive, die installierten JavaScript-Dateien und Paketmanifeste. Das Browser-Bundle importiert Engine und Canvas-Renderer ausschließlich über deren öffentliche Paketeinstiege. Der SDK-Dateibaum des Workspaces ist keine Bundle-Quelle. Vorhandene Playwright- und esbuild-Installationen aus `../candidate-main` liefern nur die Messwerkzeuge.

## Ausführung

Aus diesem Ordner nach Abschluss anderer Hardwaremessungen, mit einem jeweils neuen Ausgabedateinamen:

```sh
node run.mjs smoke new-smoke.json
node run.mjs measure new-measurement.json
```

Standard ist das zum vorhandenen Playwright passende Chromium. Mit `BROWSER_PATH` lässt sich für einen getrennten Durchgang ein installiertes Chromium/Chrome festlegen. Jeder Lauf verwendet ein neues Browserprofil. Playwright beantwortet nur die zwei lokalen Seitenressourcen aus dem Speicher. Quelltext, Archive und Messergebnisse bleiben auf dem Mac. Der Smoke prüft je einen Warmup und zwei aufgenommene Runden, der volle Lauf drei Warmups und 21 Runden je Modus und Instrumentierungsart. Das Browserbudget beträgt 60 beziehungsweise 180 Sekunden. Ein Ablauf oder ein fehlgeschlagener Check markiert die Datei unvollständig.

## Messgrenzen

- Alle Modi verwenden dieselbe 40×25-Fixur mit Seed 20260910, 1.000 gesetzten Positionen, 1.935 ungerichteten Kanten und 394 einzeiligen Texten. Jede Runde beginnt mit neu gemountetem Consumer, ausgewähltem Knoten 500 und gleichem Ausgangsviewport. Vier synchrone Kameraänderungen erzeugen einen geplanten Render. Endkamera und Input sind innerhalb einer Runde identisch. Die Reihenfolge der drei Varianten wechselt. Die CPU-Last des Systems wird mitgeschrieben.
- `off` deaktiviert die Detailreduktion. `auto` erhält bei den gesetzten Mengenschwellen den selektierten Knotentext. `structure-only` unterdrückt alle Labels. Die übrige Szene enthält keine Pfeile, Custom-Visuals oder Animationen. Im semantischen Vorlauf muss Canvas genau die erwarteten Text-IDs tatsächlich in `fillText` übergeben. Ein RGBA-Vergleich verlangt eine sichtbare Pixeländerung gegenüber `structure-only`. Die instrumentierte Textfunktion und das Pixel-Lesen sind vom Zeitlauf getrennt.
- Der semantische Vorlauf prüft für jeden Modus echte vertrauenswürdige Browser-Klicks auf Kameraschaltfläche, Knoten und Leerfläche. Jeder Zeitmesspunkt prüft dieselben öffentlichen SDK-Hit/Miss- und Selektionsresultate. Nach Destroy muss der Canvas-Host leer sein. Das ist ein DOM-Lifecycle-Check, keine Speicherleckdiagnose.
- `profile:false` lässt den Canvas-Renderer unverändert. `inputMs` misst die vier öffentlichen Kameraaufrufe. `queueAndSnapshotMs` reicht vom letzten Rücksprung bis `render:before`, schließt also RAF-Wartezeit und Engine-Snapshotvorbereitung ein. `rendererMs` reicht von `render:before` bis `render:after`. `inputToRenderAfterMs` reicht vom ersten Kameraaufruf bis `render:after`. Alle Zeitmaße sind Browser-Wanduhrintervalle auf der aufrufenden Seite. Keines dieser Maße erfasst die Präsentation auf dem Display.
- `profile:true` begrenzt zusätzliche Intervalle mit den öffentlichen, leeren Canvas-Layern. `background → underlay` umfasst räumliche Szene, Vorbereitung und Kantenausgabe. `underlay → decoration` umfasst die Knotenausgabe. `decoration → overlay` umfasst Labelauflösung, Textlayout und Ausgabe. Die Canvas-Layer kosten selbst Zeit. Die SDK-Schnittstelle bietet keinen unabhängigen Zeitgeber allein für den internen räumlichen Index. Raster-Preview ist für den 2.935-Elemente-Fall ohnehin unterhalb der Paketschwelle von 50.000 Szenenelementen.
- `summary` zeigt Median und bei mindestens 20 Messungen p95 je Zelle. `paired` zieht je Runde die Zeit von `structure-only` bei identischer Kamera ab. Ein p95 aus 21 Beobachtungen ist der zwanzigste sortierte Wert. Rohdaten, CPU-Last und Reihenfolge bleiben erhalten. Die Daten beschreiben diese eine Geräte-/Browserversion, Fixture und Labelpolitik. Ein Vergleich über Releases braucht dieselbe Fixture, Geräte-/Browser-Version und Messmethode auf beiden SHAs sowie zeitlich gepaarte Wiederholungen unter vergleichbarer Last.
- Separat bleiben lange Worker-Sitzungen und Transferkosten, die 50k-Stresszelle, physische Zielgeräte und repräsentative vielsprachige, lange, rotierte oder kollisionsplatzierte Texte. Der Zeitlauf verändert die SDK-Kamera programmatisch. Echte Touch-/Trackpad-Gesten, Display-Presentation, GPU-VRAM und Host-Workloads liegen außerhalb dieses Nachweises.

## Ergebnis vom 3. Dezember 2026

Der erfolgreiche Smoke steht in `smoke-3.json` (SHA-256 `5d17853ea6009cdd1f2d835363437e075f0d0f6239710e76329b7fa58bf66f13`). Die beiden vorigen Smoke-Dateien verzeichnen korrigierte Testannahmen zum Viewport-Konstruktor und zum Typ eines Canvas-Hintergrundtreffers. Der volle Lauf `measured.json` (SHA-256 `c359a901c103b4022dfc52fd38024b66f1140e1cde8c2751a11085376e5dfd13`) bestand mit 126 gemessenen Zeilen und zusätzlich 18 Warmup-Zeilen. 178 installierte Paketdateien stimmten mit den acht Archiven überein. Der Fixture-Digest vor und nach dem Lauf war `05ef1f19ec0aac2c6a1a8ebc3b8f1d26bb8812dba29c109f412016a4701d4a81`.

Apple M1, 8 Kerne, 8 GiB, Darwin 24.5.0, Headless Chromium 149.0.7827.55, Canvas 2D, 1280×800, DPR 1. Der Browser meldete SwiftShader als GL-Gerät. Die systemweite CPU-Auslastung lag während der Messung zwischen 24,6 und 33,8 Prozent. Alle drei nativen Knopf-/Zeigerprüfungen behielten Knoten 500 als ausgewählten Treffer, Leerfläche ergab den SDK-Typ `canvas`. Vier Kameraänderungen erzeugten bei sämtlichen Messungen einen geplanten Render. Jeder zerstörte Consumer hinterließ einen leeren Host.

| Detailmodus | Tatsächliche Textausgaben | Geänderte Pixel gegenüber structure-only | Renderer p50 / p95, ms | Szene + Kanten p50 / p95, ms | Labelpass p50 / p95, ms |
|---|---:|---:|---:|---:|---:|
| structure-only | 0 | 0 | 3,3 / 3,6 | 2,5 / 2,8 | 0,2 / 0,3 |
| auto | 1 | 612 | 3,3 / 3,6 | 2,5 / 2,8 | 0,3 / 0,4 |
| off | 394 | 236.203 | 5,0 / 5,3 | 2,4 / 2,6 | 2,1 / 2,2 |

Der uninstrumentierte Renderer brauchte bei allen sichtbaren Texten gegenüber der strukturellen Darstellung im gepaarten Median 1,7 ms mehr. Der separate instrumentierte Labelpass lag im gepaarten Median um 1,9 ms höher. Die p95-Werte von Kameraaufruf bis `render:after` betrugen 21,1 / 21,6 / 23,4 ms in der Tabellenreihenfolge. Diese Zahlen dokumentieren die Labelentscheidung dieses SDK-Stands auf einem Desktopprofil. Für einen Versionsvergleich oder eine Größen-/Latenzzusage auf anderen Profilen braucht es entsprechend gepaarte Durchgänge.
