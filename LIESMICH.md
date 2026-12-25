# RollBerry World – Gesamtpaket 2.24.0

Stand: 13. November 2026.

Dieses Paket enthält das Spiel in seiner aktuellen Fassung, das vollständige Projekt, die Versionsgeschichte und die
Arbeitsdokumentation aus der Aufwertung von 2.1.0 auf 2.24.0.

RollBerry World ist ein 3D-Fantasy-Rollenspiel für den Browser am Desktop, ohne Kampf und ohne Würfel. Alle Inhalte
entstehen im Browser; es gibt keine externen Dateien, und das ganze Spiel läuft als eine einzige HTML-Datei.

## Sofort spielen

`spiel/rollberry-world-standalone_2.24.0.html` doppelklicken. Kein Server, kein Netz, keine Installation. Unten
rechts im Hauptmenü steht die Version 2.24.0.

## Inhalt des Pakets

| Ordner oder Datei | Inhalt |
|---|---|
| `LIESMICH.md` | diese Übersicht |
| `spiel/` | das Spiel als Einzeldatei |
| `projekt/rollberry-world/` | Quelltext, Tests, Dokumentation (`docs/`), Bilder (`docs/bilder/`), fertiger Build (`dist/`); ohne `node_modules` |
| `changelog/VERSIONSUEBERSICHT.md` | eine Zeile je Version, 1.0.0 bis 2.24.0 |
| `changelog/CHANGELOG.md` | die vollständige Versionsgeschichte (Kopie aus dem Projekt) |
| `arbeitsdokumentation/ARBEITSPROTOKOLL.md` | Aufträge, Phasen, Befunde, die die Arbeitsweise geändert haben, Lieferungen |
| `arbeitsdokumentation/ARBEITSWEISE.md` | Ablauf einer Runde, Prüfkette, Prüfumgebung und ihre Grenzen |
| `arbeitsdokumentation/notizen/` | Rohnotizen aus den Runden 2.23 und 2.24 |
| `arbeitsdokumentation/abnahmeblaetter/` | Abnahmeblatt (ab 2.17.0) und Gefährten-Leitfaden (ab 2.19.0), wie sie mit jeder Version ausgeliefert wurden |
| `arbeitsdokumentation/werkzeuge/` | 114 Skripte für Proben im Browser, Auswertungen und Änderungen, mit Übersicht |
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
| Was ist offen, was käme als Nächstes? | `docs/FAHRPLAN.md` |
| Wie wurde gearbeitet und geprüft? | `arbeitsdokumentation/ARBEITSWEISE.md` und `ARBEITSPROTOKOLL.md` im Paket |

## Projekt bauen und prüfen

Voraussetzung: Node.js 20 oder neuer (geprüft mit 22). Im Ordner `projekt/rollberry-world/`:

```bash
npm ci               # Abhängigkeiten exakt nach package-lock.json; braucht einmalig Netz
npm run typecheck    # TypeScript strict
npm test             # 1162 Unit-Tests in 61 Suites
npm run build        # dist/ und dist/rollberry-world-standalone.html
npm run preview      # http://localhost:4173
```

Der Browser-Test braucht zusätzlich Playwright: `npm i -D playwright && npx playwright install chromium`, dann
`E2E_RACES=human,orc npm run e2e`.

## Prüfstand

| Prüfung | Ergebnis |
|---|---|
| Projekt aus diesem Paket in leerem Ordner: `npm ci`, Typprüfung, Tests, Build | ohne Fehler; 1162 von 1162 Tests |
| Neu gebauter `dist/` gegen den mitgelieferten | bytegleich, auch die Einzeldatei |
| Einzeldatei aus `spiel/` per `file://` | startet als 2.24.0, keine Konsolenfehler |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 |

Die beiden Browser-Tests liefen gegen genau diesen Build, vor dem Zusammenstellen des Pakets. Geprüft wurde in
Chromium mit Software-Rendering.

## Verhältnis zu den Einzellieferungen

- Das Projekt entspricht `rollberry-world_2.24.0.zip`: Quelltext, Tests, Build und Konfiguration sind bytegleich.
  Sechs Dokumente sind für dieses Paket berichtigt – `CHANGELOG.md` (Nachtrag am Ende von 2.24.0), `README.md`,
  `docs/UEBERGABE.md`, `docs/FAHRPLAN.md`, `docs/PRUEFBERICHT.md`, `docs/ABNAHME.md`. Was sich darin geändert hat,
  steht im Nachtrag des Changelogs.
- Die Einzeldatei ist bytegleich mit `rollberry-world-standalone_2.24.0.html`.
- Nicht im Paket: die Archive der Zwischenstände 2.2.0 bis 2.23.0 und die Ausgangsfassung (beides liegt als eigene
  Dateien vor), `node_modules` und die Bildschirmfotos der Prüfläufe. Ausgewählte Bilder liegen unter `docs/bilder/`.

## Nicht geprüft

Was nur auf einem echten Rechner geprüft werden kann, steht offen: die Leistung auf einer Grafikkarte (Ziel: 60
Bilder/s auf „Hoch“), ein echter Controller, Firefox und Safari, der Klang nach Gehör. Fenster kleiner als 960×540
sind ungeprüft. Der Browser-Test lief für diese Fassung mit zwei von zehn Völkern. Die Skripte unter
`arbeitsdokumentation/werkzeuge/` sind so abgelegt, wie sie benutzt wurden, und nicht für einen erneuten Lauf an
anderer Stelle geprüft. Die vollständige Liste je Version steht im Prüfbericht, die offenen Punkte im Abnahmeblatt.
