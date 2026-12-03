# Apple M1 · zwei Vergleiche derselben SDK-Archive

Lokaler neutraler SDK-Commit `b4529b1f08389f9f45e58a4dc8c540b704ed1a6d`, abgeleitet von privatem Main `14a593249c36ce0b243f49c8c551b516044804b4`. Acht streng aufgelöste SDK-Pakete aus derselben Familie. Ohne GPU-Import enthält der Vergleichseinstieg 169.109 JS-Bytes, null GPU-Module und null Worker. Die opt-in-Beispiele verwenden eigene Workerassets. Je Lauf wurden 15 Bedingungen in drei Aufwärm- und 21 Messwiederholungen erfasst. 1280 × 800, DPR 1, 1,8 Kanten/Knoten, synthetischer Seed 20260910. 80 Force-Iterationen mit Seed 82. Chrome 158.0.8127.89 auf macOS 15.5, ANGLE Metal Apple M1 mit regulären Startoptionen.

## Layout

Gesamtdauer in ms, inklusive der tatsächlichen Worker- bzw. GPU-Arbeit. Für A und B stehen Median und p95 der 21 Wiederholungen. CPU-main und CPU-worker lieferten je Größe byteidentische Positionshashes, der GPU-Solver reproduzierte seine eigenen endlichen Positionen. Bei 1.000 Knoten betrug die mittlere Kantenlänge 77,17 Einheiten auf CPU und 76,20 auf GPU.

| Knoten | Backend | A p50 / p95 | B p50 / p95 |
| --- | --- | --- | --- |
| 100 | cpuMain | 14.2 / 15.7 | 14.3 / 16.2 |
| 100 | cpuWorker | 29.2 / 30.6 | 29.6 / 31 |
| 100 | gpu | 50.8 / 51.4 | 51 / 51.5 |
| 500 | cpuMain | 93.9 / 96.6 | 93.9 / 102.6 |
| 500 | cpuWorker | 123 / 128.9 | 125.6 / 129 |
| 500 | gpu | 95.7 / 109 | 94.1 / 105.2 |
| 1000 | cpuMain | 201.8 / 213.4 | 201.3 / 215.2 |
| 1000 | cpuWorker | 239.2 / 246.9 | 239.2 / 248.8 |
| 1000 | gpu | 113.3 / 129.4 | 112.3 / 133.1 |

## Renderer

Median der 21 pro Durchgang gemessenen Pan-/Zoom-Render-p95 in ms, pro Durchgang 60 Pan- und 30 Zoomframes. Frameintervalle, Readback-Kosten und Einzelsamples stehen in der Rohmessung.

| Knoten | Backend | A Pan / Zoom | B Pan / Zoom |
| --- | --- | --- | --- |
| 100 | canvas | 1.7 / 1.6 | 1.6 / 1.6 |
| 100 | webgl | 1 / 1.4 | 1 / 1.4 |
| 500 | canvas | 2.6 / 2.6 | 2.5 / 2.6 |
| 500 | webgl | 1.7 / 3.1 | 1.7 / 3 |
| 1000 | canvas | 3.6 / 3.2 | 3.7 / 3.2 |
| 1000 | webgl | 3.4 / 5.1 | 3.4 / 4.7 |

## Grenzen und Entscheidung

Systemweite CPU-Auslastung im Median 31 % und 35 %, p95 41 % und 63 %. Einminutenlast 3,02–5,44 bzw. 2,06–8,33. Gemessen wurden JS-Heap, Backing Stores und Spitzen-RSS des dedizierten Browser-GPU-Prozesses. Eine VRAM-Messung fehlt. Die Lebenszyklustests bestätigten Kontextverlust, Canvas-Fallback, Wiederherstellung, unmount/destroy, CPU-Fallback mit identischen Resultaten und Abort. Hardwareerkundung und tatsächliche SDK-Backendmeldungen stimmten überein.

Canvas und CPU bleiben die Defaults. Der GPU-Renderer und das GPU-Layout sind getrennte experimentelle Opt-ins. Auf diesem M1 ist bei 1.000 Knoten der gemessene GPU-Solver schneller. Die Renderer-Zahlen hängen von Geste und Größe ab. Daraus folgt keine allgemeine Schwelle für eine automatische Umschaltung. Die separate H1-Optimierung hat eigene A/B- und A/A-Akzeptanzgrenzen. Am finalen Release-SHA und auf weiteren beanspruchten Geräteklassen erneut prüfen.

| Rohdatei | SHA-256 |
| --- | --- |
| physical-comparison.json | `c3931ca1dcb6f860a32f26b24ed1d491400da566c2022f8c54f2b0b09cc5771c` |
| physical-control.json | `1ce97170b8e5d9862c1867615c4b28e8072672f2da3841289f535c68ac792412` |
