# Private Messbelege auf dem Apple M1

Die neutrale SDK-Probe ist `b4529b1f08389f9f45e58a4dc8c540b704ed1a6d`. Prüftools und synthetische Vergleichsseiten stammen vom privaten Main `14a593249c36ce0b243f49c8c551b516044804b4`. Die acht verwendeten Paket-Hashes sind in beiden Original-JSON-Dateien eingebettet. Für einen lokalen Nachlauf liegt dieser Tool-Checkout als `candidate-main` neben den beiden Messordnern. Die Build- und Browser-Werkzeuge folgen seinem Lockfile. Die Tarballs werden getrennt aus der zugeordneten Kandidatenfamilie installiert.

- [GPU-Ergebnisse, Rohhashes und Grenzen](gpu-verification/GPU-RESULTS.md)
- [Labelkosten, Scheduling und Wiederholung](perf-labels/README.md)
- Die gzip-Dateien enthalten die unveränderten Rohprotokolle. Beim Entpacken ohne Umformatierung stimmen ihre SHA-256-Werte mit den zugehörigen Berichten überein.

Die H1-Messung verwendet eine andere Basis und Fragestellung. Der in Issue #10 hinterlegte Patch (`a9bb680267f8aede8044775488d41603db5c03ab2790c368c62a8122e813c7aa`) ließ sich auf dem Merge-SHA von #59 (`9668e8496cb31b01d8c138b7805081e5c631d7e0`) exakt anwenden. Beide Builds inklusive Renderer-Beispiel bestanden lokal. Der Mess-Treiber verwendet reguläre Chrome-Startoptionen und prüft Metal M1 explizit. Der Lastwächter aus Issue #10 lieferte beim ersten Versuch 188 Vorabfenster. Der Median betrug 1,51 externe CPU-Kerne, der stärkste Einzelprozess im Median 0,80 Kerne. Innerhalb acht Minuten gab es keine Sequenz von acht gültigen Fenstern und damit keine gültige H1-Stichprobe. Die Lastgrenzen blieben unverändert.
