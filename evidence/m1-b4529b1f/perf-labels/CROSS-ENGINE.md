# Szenen-, Label- und Schedulingprüfung in WebKit und Firefox

Die Playwright-Distributionen webkit-2311 und firefox-1532 auf dem Mac werden seriell im Desktopprofil aufgerufen. Die Chromium-Belege stehen separat. Die Probe und das an den Browser ausgelieferte SDK-Bundle müssen bytegleich zum Chromium-Vergleich sein. Digest und Provenienz werden jeweils vor dem Start geprüft.

Aus diesem Ordner nach Freigabe des lokalen Messfensters, mit neuen Ausgabedateinamen:

```sh
node cross-engine.mjs webkit smoke webkit-smoke.json
node cross-engine.mjs webkit measure webkit-measured.json
node cross-engine.mjs firefox smoke firefox-smoke.json
node cross-engine.mjs firefox measure firefox-measured.json
```

Eine Vollmessung setzt den grünen Smoke derselben Engine voraus. Der Renderer läuft im tatsächlichen Browserprozess. Der Nachweis verlangt Prozessdaten aus genau der gecachten Engine-Distribution sowie User-Agent, Browserversion, Standard-Canvas, CSS-Viewport 1280×800, DPR 1 und die gepinnte JSON-Fixture. Die Steuerung läuft über die native Playwright-Verbindung jeder Engine. Es gibt keine CDP-Abfrage. Bei Firefox gehört ein neu gestarteter Child-Prozess vom Typ plugin-container zum Browser. Bei WebKit können neue WebContent-XPC-Prozesse als Kinder von launchd erscheinen. Die Probe speichert nur Prozessnummern und Dateinamen der exakt gewählten Distribution.

Die Zielwerte für die 394 konkreten fixture-eigenen Texte, den ausgewählten Knoten 500, die Leerfläche, die vier Kameraänderungen und Destroy sind semantische SDK-Checks. Der strukturreine A/A-Kontrollfall prüft nach erneutem Mount dieselben Pixel innerhalb jeder Engine. Sichtbarkeit wird zusätzlich über Pixelunterschiede zwischen den drei Modi innerhalb derselben Engine belegt. Schriftglättung, einzelne Pixelwerte, exakte Anzahlen veränderter Pixel und Zeitwerte dürfen sich zwischen den Browsern unterscheiden. Zur Interpretation der Labelpass-Arme protokolliert der Runner die beobachtete positive Zeitauflösung des Browser-Timers. Ein gemessener Nullwert kann bei kurzem Intervall unter dieser Auflösung liegen. Der Profilvergleich bleibt ein Headless-Desktopversuch auf einem M1. Er qualifiziert keine echten Mobilgeräte oder Touch-Eingabe.

## Ergebnis vom 3. Dezember 2026

Smoke und Vollmessung liefen seriell auf Apple M1/Darwin 24.5.0 durch. Der WebKit-WebContent-XPC-Prozess der gecachten Distribution und der Firefox-Browser mit neuen plugin-container-Kindern wurden beobachtet. Beide Browser meldeten 1280×800, DPR 1, null Touchpunkte und eine Timerstufe von 1 ms. Pro Engine liefen drei Warmups und 21 Messungen je Variante mit und ohne Profil-Layer, insgesamt 126 gemessene Zeilen pro Browser.

| Browser | Strukturrein, automatisch, alle Texte (Anzahl) | Veränderte Pixel automatisch / alle | Renderer p95 strukturrein / automatisch / alle | Labelpass p95 strukturrein / automatisch / alle | Gepaarter Median Renderer alle minus strukturrein |
|---|---:|---:|---:|---:|---:|
| WebKit 26.5 | 0 / 1 / 394 | 584 / 225.154 | 5 / 5 / 10 ms | 1 / 1 / 4 ms | +3 ms |
| Firefox 151.0 | 0 / 1 / 394 | 587 / 226.865 | 18 / 15 / 19 ms | 1 / 1 / 4 ms | +4 ms |

Je Engine waren die beiden strukturreinen Referenzbilder bytegleich. Alle nativen Klicks trafen Knoten 500 bzw. freie Canvasfläche, Selektion und leerer Host nach Destroy wurden bestätigt. Vier programmatische Kameramutationen erzeugten in jeder Zelle genau einen geplanten Render. Die Zeit vom ersten Aufruf bis render:after lag im p95 bei WebKit bei 22/22/28 ms und bei Firefox bei 33/39/42 ms (gleiche Reihenfolge). Die zeitlich getrennten Durchgänge zeichneten systemweite CPU-Last von 20,6–42,4 % bzw. 19,5–49,0 % auf. Die Zahlen beziehen sich auf die jeweilige Engine und dieses Desktopprofil.

| Datei | SHA-256 |
|---|---|
| webkit-smoke.json | 62365604ae6b0c0349f9a0b5b8222155ddbc99c006268a4cc5df8a15140bbf22 |
| webkit-measured.json | 5ebe5673b1beccebe97f6984790d37ee1a88a5d5366035d674be71fb5945b9bb |
| firefox-smoke.json | 666684e2fc14e7c23ca5a91b6fb7eba3322a4bd47038e47cae1e4004f476e053 |
| firefox-measured.json | 85e3b4c0522bf964307be71f3d0ddb4bce1f2e1650cbc279803c223db3b794a8 |
