# RollBerry World – Gesamtpaket 3.5.0

Stand: 26. Dezember 2026.

Dieses Paket enthält das Spiel in seiner aktuellen Fassung, das vollständige Projekt, die Versionsgeschichte und die
Arbeitsdokumentation der Aufwertung ab 2.1.0. Version 3.0.0 hat Figuren, Tiere und Landschaft neu gebaut, 3.1.0
Monster und Gebäude, 3.2.0 Innenräume, Hände, Requisiten und Gegenstände,
3.3.0 bewegt Finger, Haare und Umhänge, 3.4.0 erneuert Licht und Oberflächen und bringt die Stufe „Ultra“, 3.5.0 ersetzt die ganze Oberfläche; Inhalt, Aufträge und Spielstände sind dieselben wie in 2.24.0.

RollBerry World ist ein 3D-Fantasy-Rollenspiel für den Browser am Desktop, ohne Kampf und ohne Würfel. Alle Inhalte
entstehen im Browser; es gibt keine externen Dateien, und das ganze Spiel läuft als eine einzige HTML-Datei.

## Sofort spielen

`spiel/rollberry-world-standalone_3.5.0.html` doppelklicken. Kein Server, kein Netz, keine Installation. Unten
rechts im Hauptmenü steht die Version 3.5.0. Die früheren Fassungen 3.4.0, 3.3.0, 3.2.0, 3.1.0, 3.0.0 und 2.24.0 liegen zum Vergleich
daneben.

## Inhalt des Pakets

| Ordner oder Datei | Inhalt |
|---|---|
| `LIESMICH.md` | diese Übersicht |
| `spiel/` | das Spiel als Einzeldatei: 3.5.0 sowie die früheren Fassungen 3.4.0, 3.3.0, 3.2.0, 3.1.0, 3.0.0 und 2.24.0 |
| `projekt/rollberry-world/` | Quelltext, Tests, Dokumentation (`docs/`), Bilder (`docs/bilder/`); `dist/` entsteht mit `npm run build`, `node_modules` mit `npm ci` |
| `changelog/VERSIONSUEBERSICHT.md` | eine Zeile je Version, 1.0.0 bis 3.5.0 |
| `changelog/CHANGELOG.md` | die vollständige Versionsgeschichte (Kopie aus dem Projekt) |
| `arbeitsdokumentation/ARBEITSPROTOKOLL.md` | Aufträge, Phasen, Befunde, die die Arbeitsweise geändert haben, Lieferungen |
| `arbeitsdokumentation/ARBEITSWEISE.md` | Ablauf einer Runde, Prüfkette, Prüfumgebung und ihre Grenzen |
| `arbeitsdokumentation/notizen/` | Rohnotizen aus den Runden 2.23 und 2.24 |
| `arbeitsdokumentation/abnahmeblaetter/` | Abnahmeblatt (ab 2.17.0) und Gefährten-Leitfaden (ab 2.19.0), wie sie mit jeder Version ausgeliefert wurden |
| `arbeitsdokumentation/werkzeuge/` | Skripte für Proben im Browser, Auswertungen und Änderungen, mit Übersicht (114 aus 2.2 bis 2.24, dazu Bildbögen und Messung ab 3.0 in `grafik_3x/`, Referenzbilder und Messung auf der Grafikkarte ab 3.4 in `referenz/`, Bilder aller Fenster und Menüs ab 3.5 in `oberflaeche/`) |
| `arbeitsdokumentation/protokolle/` | Rohausgaben der Prüfläufe, mit Übersicht |

## Wo steht was

Die Pfade gelten ab `projekt/rollberry-world/`, wenn nichts anderes dabeisteht.

| Frage | Dokument |
|---|---|
| Was hat sich wann geändert? | `changelog/VERSIONSUEBERSICHT.md` im Paket für den Überblick, `CHANGELOG.md` im Einzelnen |
| Was wurde geprüft – und was nicht? | `docs/PRUEFBERICHT.md`, je Version mit Befunden, Ergebnissen und dem Abschnitt „Nicht geprüft“ |
| Ist der Stand abnahmefähig? Wie prüfe ich ihn selbst in zehn Minuten? | `docs/ABNAHME.md` |
| Wie baue, betreibe und veröffentliche ich das Spiel? Wie ist es aufgebaut? | `docs/UEBERGABE.md`, `README.md` |
| Welche Regeln gelten für Gespräche, Tagespläne und Zurufe? | `docs/UEBERGABE.md`, Abschnitt 5 |
| Wie füge ich Völker, Figuren, Aufträge, Orte hinzu? | `docs/ERWEITERN.md` |
| Wie sprechen und handeln die sieben Gefährten? | `docs/GEFAEHRTEN.md` |
| Was ist offen, was käme als Nächstes? | `docs/PLAN_AAA.md` (Etappen ab 3.4), `docs/FAHRPLAN.md`, Abschnitt „Offen“ |
| Woran wurde zuletzt gearbeitet, was ist pausiert? | `docs/PLAN_ROBEN.md` (lange Roben als Stoff) |
| Wie wurde gearbeitet und geprüft? | `arbeitsdokumentation/ARBEITSWEISE.md` und `ARBEITSPROTOKOLL.md` im Paket |

## Projekt bauen und prüfen

Voraussetzung: Node.js 20 oder neuer (geprüft mit 22). Im Ordner `projekt/rollberry-world/`:

```bash
npm ci               # Abhängigkeiten exakt nach package-lock.json; braucht einmalig Netz
npm run typecheck    # TypeScript strict
npm test             # 1253 Unit-Tests in 72 Suites
npm run build        # dist/ und dist/rollberry-world-standalone.html
npm run preview      # http://localhost:4173
```

Der Browser-Test braucht zusätzlich Playwright: `npm i -D playwright && npx playwright install chromium`, dann
`E2E_RACES=human,orc npm run e2e`.

## Prüfstand

| Prüfung | Ergebnis |
|---|---|
| Typprüfung und Unit-Tests | ohne Fehler; 1253 von 1253 Tests in 72 Suites |
| Einzeldatei aus `spiel/` per `file://`, auf allen vier Stufen | startet als 3.5.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 |

Die beiden Browser-Tests liefen gegen den Build, aus dem die Einzeldatei stammt, in Chromium mit Software-Rendering. Bilder und
Messung liefen im installierten Chrome auf einer RTX 5060 Ti.

3.5.0 ändert an der Grafik nichts und wurde nicht neu gemessen. 3.4.0 braucht dort in 1440p höchstens 4,2 ms Grafikzeit je Bild auf „Hoch“ und 4,9 ms auf „Ultra“,
im Gespräch im Freien dort bis 7,1 ms. „Niedrig“ und „Mittel“ kosten so viel wie in
3.3.0, „Hoch“ bis zu 0,2 ms mehr.

3.3.0 kostet gegenüber 3.2.0 praktisch keine zusätzliche Rechenzeit (−2 bis +4 % je Bild, im Bereich der Messschwankung).
3.2.0 brauchte im Dorf 1 bis 16 % mehr Rechenzeit je Bild als 3.1.0, im Wald 19 bis 35 %, in Räumen, Gruft und Stollen je nach
Ort und Stufe zwischen 7 % weniger und 49 % mehr; der Start dauert rund 2 s länger. 3.0.0 war gegenüber 2.24.0 deutlich teurer
geworden (13 bis 52 %, im Wald auf „Hoch“ gut das Doppelte), 3.1.0 nur im Dorf (3 bis 17 %). Die Messwerte stehen im Prüfbericht.

## Nicht geprüft

Was nur auf einem echten Rechner geprüft werden kann, steht offen: die Leistung auf schwächeren Grafikkarten,
ein echter Controller, Firefox und Safari, der Klang nach Gehör. Fenster kleiner als 960×540
sind ungeprüft. Der Browser-Test lief für diese Fassung mit zwei von zehn Völkern. Die Skripte unter
`arbeitsdokumentation/werkzeuge/` sind so abgelegt, wie sie benutzt wurden, und nicht für einen erneuten Lauf an
anderer Stelle geprüft. Die vollständige Liste je Version steht im Prüfbericht, die offenen Punkte im Abnahmeblatt.
