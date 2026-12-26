# Arbeitsweise und Prüfumgebung

Wie in den Runden 2.2.0 bis 2.24.0 gearbeitet und geprüft wurde – und wo die Grenzen der Prüfung liegen. Wer das
Projekt weiterführt, findet hier das Verfahren; die verbindlichen Regeln für Inhalte stehen in
`projekt/rollberry-world/docs/UEBERGABE.md` und `docs/ERWEITERN.md`.

## Ablauf einer Runde

1. **Ziel festlegen** und in `docs/FAHRPLAN.md` eintragen.
2. **Umsetzen.** Inhalte sind Daten mit festen IDs (`src/data/`), Logik ist frei von three.js und DOM
   (`src/systems/`, `src/rules/`, `src/world/`), Darstellung liegt in `src/engine/`, Oberfläche in `src/ui/`,
   `src/game.ts` verbindet.
3. **Prüfen** mit der Kette unten. Befunde werden behoben; wo sie eine Ursache haben, wird die Ursache als Test
   festgeschrieben.
4. **Dokumentieren:** `CHANGELOG.md`, `README.md`, `docs/PRUEFBERICHT.md` mit dem Abschnitt „Nicht geprüft“,
   `docs/FAHRPLAN.md`, `docs/ABNAHME.md`; je nach Thema auch `docs/UEBERGABE.md`, `docs/ERWEITERN.md`,
   `docs/GEFAEHRTEN.md`.
5. **Ausliefern:** Archiv ohne `node_modules`, Einzeldatei, Abnahmeblatt – als neue Dateien mit der Versionsnummer
   im Namen neben die Originale. Nichts wird überschrieben.

## Prüfkette

| Schritt | Befehl | Erwartung in 3.5.0 |
|---|---|---|
| Typprüfung | `npx tsc --noEmit` | ohne Fehler |
| Unit-Tests | `npx vitest run` | 1253 von 1253 in 72 Suites |
| Build | `npm run build` | `dist/` und `dist/rollberry-world-standalone.html` |
| Gezielte Proben im Browser | Skripte unter `werkzeuge/` gegen `vite preview` | je Probe im Prüfbericht |
| Browser-Test, „Niedrig“ | `E2E_URL=http://localhost:4179/ E2E_RACES=human,orc node e2e/run-e2e.mjs` | 32 von 32 |
| Browser-Test, Start auf „Hoch“ | `E2E_URL='http://localhost:4179/?quality=high' E2E_RACES=human node e2e/run-e2e.mjs` | 31 von 31 |
| Einzeldatei | `node werkzeuge/standalone.mjs <Datei> <Bild>` öffnet sie per `file://` | meldet die Version, keine Konsolenfehler |
| Paket | Archiv prüfen, in leerem Ordner entpacken, `npm ci`, Typprüfung, Tests, Build | wie oben |

Der Browser-Test läuft gegen den fertigen Build, in einem Fenster von 960×540. Während ein Lauf den Ordner `dist/`
benutzt, wird nicht neu gebaut.

## Prüfumgebung und ihre Grenzen

Alle Browser-Prüfungen liefen in Chromium über Playwright, mit Software-Rendering auf zwei Prozessorkernen.

- **Das Spiel läuft dort weit unter Echtzeit**, in vollen Szenen mit etwa einem Bild je Sekunde. Wege über
  Spielstunden lassen sich nicht in vertretbarer Zeit beobachten. `debug.setTime()` stellt die Uhr und setzt dabei
  alle Figuren an ihren Platz – das zeigt den Platz, beweist aber nicht, dass die Figur ihn zu Fuß erreicht. Deshalb
  werden Wegzeiten gegen das Wegenetz gerechnet (`tests/tagesplaene.test.ts`), und ein Test lässt alle Bewohner zwei
  Spieltage mit der echten Bewegungslogik laufen, ohne Bild (`tests/tageslauf_sim.test.ts`).
- **Echte Grafikkarte erst seit 3.4.** Bis 3.3 sind Bildkosten nur als Vergleich alt gegen neu mit Software-Rendering gemessen.
  Seit 3.4 messen `werkzeuge/referenz/` und `werkzeuge/grafik_3x/` auf der eingebauten Karte (RTX 5060 Ti); der Browser-Test
  läuft weiter mit Software-Rendering.
- **Kein Ton.** Erzeugte Klänge und Musik lassen sich nicht anhören.
- **Kein echter Controller.** Geprüft mit einem vorgetäuschten Gamepad.
- **Nur Chromium.** Firefox und Safari sind ungeprüft.

Daraus ergibt sich die feste Liste „Offen – braucht deinen Rechner“ im Abnahmeblatt.

## Schnittstelle für Proben

Das Spiel stellt im Browser `window.__game` bereit. Die Proben nutzen vor allem:

| Aufruf | Zweck |
|---|---|
| `debug.state()` | Spielstand lesen und für eine Probe vorbereiten (Gegenstände, Aufträge, Flags) |
| `debug.mode()`, `debug.info()` | Modus und Bildzähler |
| `debug.teleport(bereich, x, z, drehung)` | Spielfigur versetzen |
| `debug.setTime(minute)` | Uhr stellen (setzt Figuren an ihren Platz, siehe oben) |
| `debug.npc(id)` | Ort, Platz, Tätigkeit und Bewegung einer Figur |
| `debug.selection()`, `debug.faceTowards(x, z)`, `debug.interact()` | anvisieren und ansprechen wie mit der Taste |
| `debug.dialog()`, `chooseDialogOption(i)` | Gespräch lesen und Antwort wählen |
| `updateSettings({...})`, `world.syncState(state)` | Einstellungen setzen; Welt an einen geänderten Spielstand angleichen |
| Adresse `?quality=low\|medium\|high` | Startstufe der Grafik |

Die gemeinsamen Helfer der Proben stehen in `werkzeuge/lib.mjs`.

## Regeln, die aus Befunden entstanden sind

| Test | Was er festschreibt |
|---|---|
| `tests/dialog_quality.test.ts` | Gesprächsregeln R1 bis R15: nichts über die Spielfigur voraussetzen, Name zuerst, ein Sprecher je Schritt, Szenen nur mit Anwesenden, Ort statt Uhrzeit, keine unterstellte Stimmung, kein vorausgesetztes Wissen, Text passt ins Feld |
| `tests/feuerrunde.test.ts` | Alle sieben Gefährten sitzen abends gleichzeitig am Feuer, gerechnet gegen die Wegzeiten |
| `tests/tagesplaene.test.ts` | Jeder Weg existiert, jede Figur kommt an und bleibt, keine zwei auf demselben Fleck, gesessen wird nur auf Sitzen; 40 Aussagen über Aufenthaltsorte |
| `tests/tageslauf_sim.test.ts` | Zwei Spieltage mit der echten Bewegungslogik: Ankunft, Aufenthalt, Abstand, Runden, Zuwenden |
| `tests/zurufe.test.ts` | Ein Zuruf setzt nur voraus, was seine Filter sicherstellen |
| `tests/oberflaeche_text.test.ts` | Einblendungen in ganzen Sätzen, Dauer nach Lesezeit |

Der Wortlaut der Regeln steht in `docs/UEBERGABE.md`, Abschnitte „Gespräche schreiben“ und „Tagespläne, Begrüßungen
und Zurufe“.

## Zahlen, mit denen gerechnet wird

Eine Spielminute dauert eine Sekunde. Figuren gehen 1,35 m/s. Die Uhr läuft also sechzigmal so schnell wie die Beine:

| Weg | Spielminuten |
|---|---|
| Markt → Mühle | 31 |
| Schmiede → Goldener Krug | 44 |
| Lindenbruch → Markt | 111 |
| Dorf → Mondlichtung | 155 |

## Texte

Alle Texte sind deutsch, die Anrede ist „du“. Typografie wird über alle Texte geprüft (`werkzeuge/typo.ts`,
4 135 Zeichenketten): deutsche Anführungszeichen, typografischer Apostroph, Auslassungszeichen, Gedankenstrich, keine
doppelten Leerzeichen. Anreden und Bezeichnungen der Spielfigur haben zwei Formen (`{Landsmann|Landsfrau}`).

## Was in diesem Ordner liegt

| Ordner oder Datei | Inhalt |
|---|---|
| `ARBEITSPROTOKOLL.md` | Aufträge, Phasen, Befunde, Lieferungen |
| `ARBEITSWEISE.md` | dieses Dokument |
| `notizen/` | Rohnotizen aus 2.23 und 2.24 (Zwischenstände) |
| `abnahmeblaetter/` | Abnahmeblatt und Gefährten-Leitfaden, wie sie mit jeder Version ausgeliefert wurden |
| `werkzeuge/` | Proben, Auswertungen und Änderungsskripte; Übersicht in `werkzeuge/LIESMICH.md` |
| `protokolle/` | Ausgaben der Prüfläufe; Übersicht in `protokolle/LIESMICH.md` |
