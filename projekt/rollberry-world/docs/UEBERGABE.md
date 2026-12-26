# Übergabe – RollBerry World 3.5.0

Stand: 26. Dezember 2026. Dieses Dokument fasst zusammen, was übergeben wird, wie man es betreibt, prüft und
weiterentwickelt, und was bewusst offen ist. Details stehen in den verlinkten Dokumenten. (Die erste Fassung dieses
Dokuments beschrieb die Übergabe 2.1.0 vom 10. November 2026; sie ist für das Gesamtpaket auf den heutigen Stand
gebracht. Wo ein Messwert noch aus 2.1.0 stammt, steht das dabei.)

| Dokument | Inhalt |
|---|---|
| [`README.md`](../README.md) | Spiel, Steuerung, Heldensystem, Welt, Leistung, Bedienung, Stabilität, Projektstruktur, Einschränkungen |
| [`CHANGELOG.md`](../CHANGELOG.md) | Versionsgeschichte 1.0.0 → 3.5.0, je Version was sich geändert hat |
| [`docs/ABNAHME.md`](ABNAHME.md) | Abnahmeblatt: Lieferumfang, Prüfstand, Selbstprüfung in zehn Minuten, Offenes |
| [`docs/PRUEFBERICHT.md`](PRUEFBERICHT.md) | alle tatsächlich durchgeführten Prüfungen je Version mit Ergebnissen, Messwerten und dem, was nicht geprüft wurde |
| [`docs/FAHRPLAN.md`](FAHRPLAN.md) | Ziel jeder Runde, Erledigtes, Offenes in empfohlener Reihenfolge |
| [`docs/PLAN_AAA.md`](PLAN_AAA.md) | Fahrplan ab 3.4 in sieben Etappen: Licht, Schaustück, Figuren, Bewegung, Klang; Etappen 1 und 2 sind erledigt |
| [`docs/PLAN_ROBEN.md`](PLAN_ROBEN.md) | Pausierte Arbeit: lange Roben als Stoff – Befund, Lösungsweg, Abnahme |
| [`docs/ERWEITERN.md`](ERWEITERN.md) | Anleitung: Völker, Klassen, Gegenstände, Bewohner, Dialoge, Aufträge, Tipps, Kreaturen, Hürden, Gebäude, Dungeons, Leistung, Robustheit |
| [`docs/GEFAEHRTEN.md`](GEFAEHRTEN.md) | Spielleitfaden der sieben Gefährten und seine Umsetzung: Stimme, Gestik, Questlinien, Gesprächsregeln |
| [`docs/SPEC_WELT.md`](SPEC_WELT.md), [`docs/SPEC_INTERN.md`](SPEC_INTERN.md) | Baupläne aus der Entstehung (Schnittstellen, Regeln); maßgeblich ist heute der Code |

**Festlegungen (10. November 2026, gelten weiter):** Alle Inhalte bleiben erzeugt – keine externen Assets, das Spiel
bleibt eine einzige Datei. Es gibt keinen Kampf und keine Würfel. Ziel ist der Desktop-Browser; „Hoch“ soll auf einer
eigenständigen Mittelklasse-Grafikkarte mit 60 Bildern/s laufen, Onboard-Grafik läuft auf „Mittel“ und „Niedrig“.
Die sieben Gefährten (Yaevis, Tibba, Thorwall, Pelaios, Milo, Lionora, Allanon) sind mit Name, Volk, Klasse und
Geschlecht vorgegeben und der Mittelpunkt des Spiels.

---

## 1. Was übergeben wird

- **Das Spiel:** RollBerry World – ein 3D-Fantasy-Rollenspiel ohne Kampf und Würfel für den Browser (Three.js,
  TypeScript). Ein Tal mit dem Dorf Eichenfurt, dem Weiler Lindenbruch, dem Lager der Gefährten am Silberlauf,
  Köhlerei, Steinkreis, Altem Zollhaus, Hof Grünwiese, Dämmerwald und Alter Warte. Elf begehbare Gebäude (Taverne
  und Rathaus mit Obergeschoss), dazu Gruft und Silberstollen als Dungeons.
- **Inhalt in Zahlen** (aus den Daten gezählt): 31 Figuren mit Tagesablauf, darunter die sieben Gefährten; 32
  Gespräche mit 708 Knoten; 278 Zurufe; ein Einstieg, 27 Aufträge und eine Hauptgeschichte mit fünf Ausgängen und
  Epilog; zwölf Kreaturenarten; 159 Gegenstände; sieben Händler; Angeln (drei Stellen, sechs Arten) und Kochen (sechs
  Gerichte); 20 Lesetexte. Heldensystem: zehn Völker, sechs Klassen, sechs Hintergründe, 17 Talente, 19 Fähigkeiten.
  Die Spielzeit ist nicht neu gemessen; zum Stand 2.1.0 waren es zwei bis drei Stunden bei einem Einstieg und acht
  Aufträgen.
- **Quellcode** mit Tests (1253 Unit-Tests in 72 Suites; Browser-Ende-zu-Ende-Test mit 30 Prüfungen und einer
  weiteren je geprüftem Volk), Prüfseiten unter `dev/`.
- **Fertiger Build** in `dist/`: Web-Version (`index.html` + `assets/`) und `rollberry-world-standalone.html`
  (eine Datei, läuft per Doppelklick ohne Server und ohne Netz).
- **Dokumentation** (siehe oben) und Bilder in `docs/bilder/`.

Alle Modelle, Texturen, Klänge und die Musik entstehen zur Laufzeit im Browser. Es gibt keine externen Assets und
keine Netzwerkzugriffe; einzige Laufzeitabhängigkeiten sind three.js und die Schriften Bricolage Grotesque und Alegreya (lokal
gebündelt).

## 2. Betrieb

### Voraussetzungen
- Entwicklung: Node.js 20 oder neuer (getestet mit 22), `npm install` einmalig mit Netzwerk.
- Spielen: aktueller Browser mit WebGL 2 – vorgesehen für Chrome, Edge, Firefox und Safari 16+, geprüft nur in
  Chromium-basierten Browsern (siehe Abschnitt 6). Ziel sind auch Laptops mit Onboard-Grafik; gemessen auf einer
  Intel Iris Graphics 5100 (2013).

### Befehle
```bash
npm run dev        # Entwicklungsserver http://localhost:5173
npm run build      # Typprüfung + Build nach dist/ + Einzeldatei
npm run preview    # dist/ lokal ausliefern http://localhost:4173
npm test           # Unit-Tests (Vitest)
npm run e2e        # Browser-Test gegen den Build (Playwright, einmalig: npm i -D playwright && npx playwright install chromium)
                   # E2E_RACES=human,orc begrenzt die Völkerprüfung; E2E_URL=…?quality=high startet auf „Hoch“
```

### Veröffentlichen
- `dist/` ist eine rein statische Seite: auf jeden Webserver oder statischen Hoster kopieren. Keine besonderen
  Header nötig (kein COOP/COEP).
- Empfohlen: **HTTPS** (der Browser gewährt dauerhaften Speicher für Spielstände nur in sicheren Kontexten);
  `assets/*` mit langem Cache ausliefern (Dateinamen enthalten Prüfsummen), `index.html` ohne Cache. Liegen `.br`/`.gz`
  daneben und unterstützt der Server vorkomprimierte Dateien, werden diese genutzt.
- Die Einzeldatei braucht gar keinen Server.

### Gespeicherte Daten im Browser (`localStorage`)
| Schlüssel | Inhalt |
|---|---|
| `eichenfurt.settings` | Einstellungen (geprüft über `sanitizeSettings`, fehlende Felder erhalten Vorgaben) |
| `eichenfurt.save.<platz>` | Spielstände: `auto`, `quick`, `slot1` … `slot5` – JSON mit Format, Version (2), Prüfsumme, Metadaten |
| `eichenfurt.thumb.<platz>` | Vorschaubild zum Spielstand (JPEG als data:-URL, höchstens 60 KB) |
| `eichenfurt.launch` | Startmarkierung für den sicheren Start |

Dazu der BroadcastChannel `eichenfurt.instance` (nur ein spielender Tab). Spielstände älterer Version (v1) werden
beim Laden migriert; beschädigte, manipulierte oder neuere Stände werden mit Begründung abgelehnt. Export/Import als
JSON-Datei über „Spielstände“.

## 3. Aufbau in Kürze

```
main.ts ── GPU-Einstufung, sicherer Start ──► Game (game.ts)
                                               │  Modi: Menü · Erschaffung · Spiel; Schleife je Bild:
                                               │  Bedarf → Update (Spieler, Kamera, Bewohner, Kreaturen, Interaktion,
                                               │  Aufträge, HUD, Tipps, Autospeichern) → Klang → Rendern
        ┌──────────────────────┬───────────────┼────────────────────┬───────────────────────┐
   engine/ (three.js)      systems/ (rein)   rules/ (rein)        data/ (Inhalte)       ui/ (DOM/CSS)
   World, Graphics,        state, quests,    hero: Werte, Stufen,  Völker, Klassen,      UIController über
   Post, Kamera, Figuren,  dialog, trade,    Hürden, Gefahren      Aufträge, Dialoge,     den Vertrag ui/api.ts
   Kreaturen, Fähigkeiten, inventory, save,                       Welt, Gegenstände
   Wetter, Audio           hints, hudLogic
```

- **Reine Logik** (`systems/`, `rules/`, `world/`) hat keine Abhängigkeit zu three.js oder dem DOM und wird per
  Vitest geprüft; `engine/` stellt dar, `ui/` bedient, `game.ts` verbindet.
- **Inhalte** liegen als Daten mit stabilen IDs in `src/data/` (Spielstände referenzieren sie – IDs nicht umbenennen).
- **Grafikbudgets** je Stufe zentral in `src/engine/quality.ts`; Automatik, dynamische Auflösung, Bildratenbegrenzung
  und Leistungstest unter `src/engine/perf/`.

## 4. Abnahme in fünf Schritten

1. Paket entpacken, im Ordner `npm ci` (installiert exakt die Versionen aus `package-lock.json`).
2. `npm run typecheck` und `npm test` – ohne Fehler, 1253 Tests in 72 Suites bestanden.
3. `npm run build` – erzeugt `dist/` und `dist/rollberry-world-standalone.html` neu.
4. `npm run preview` und im Browser `http://localhost:4173` öffnen: neues Spiel, Allanon am Startpunkt ansprechen,
   Einstiegsauftrag bis Berthold, Speichern und Laden (Vorschaubild im Spielstand). Mehr dazu in
   `docs/ABNAHME.md`, Abschnitt „In zehn Minuten selbst prüfen“.
5. Optional `npm i -D playwright && npx playwright install chromium`, dann `E2E_RACES=human,orc npm run e2e` –
   32 von 32 Prüfungen. Ohne die Angabe prüft der Lauf die Heldenerschaffung für alle zehn Völker (acht Prüfungen
   mehr; so ist er für diese Fassung nicht gelaufen).

Das Paket enthält keinen Git-Verlauf; die Entwicklungsschritte stehen in `CHANGELOG.md`, die Prüfungen in
`docs/PRUEFBERICHT.md`.

## 5. Qualitätssicherung

| Prüfung | Ergebnis | Stand |
|---|---|---|
| TypeScript strict (`npm run typecheck`) | ohne Fehler | 3.5.0 |
| Unit-Tests (`npm test`) | 1253 Tests in 72 Suites bestanden | 3.5.0 |
| Browser-Test (`npm run e2e`), Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler und ohne Netzwerkzugriff | 3.5.0 |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 | 3.5.0 |
| Einzeldatei per `file://` | startet ohne Netz als 3.5.0, ohne Konsolenfehler | 3.5.0 |
| 23 Ansichten bei 1280×720, 1024×600 und 960×540 (automatische Suche nach abgeschnittenem Text und Knöpfen außerhalb des Fensters) | ohne Befund | 3.5.0 |
| Ein ganzer Tag aller Bewohner mit der echten Bewegungslogik (`tests/tageslauf_sim.test.ts`) | jede Figur kommt an, keine zwei stehen ineinander, die sieben sitzen 19:30–21:30 Uhr am Feuer | 3.4.0 |
| Pflichtmechaniken im Browser (Kontextverlust, Tab-Übernahme, sicherer Start, Sichern beim Verlassen) | 16 von 16 | 2.1.0 |
| Leistung auf Intel Iris 5100 | Laden 10,4–12,2 s; gleichmäßige 30 Bilder/s bei voller 1080p-Auflösung in Markt und Wald | 2.1.0 |

Wie gemessen und geprüft wurde, steht in `docs/PRUEFBERICHT.md` – je Version auch das, was **nicht** geprüft werden
konnte. Die automatischen Browser-Prüfungen laufen in Chromium mit Software-Rendering; Messwerte auf echter Hardware
schwankten auf dem Testrechner um etwa ±20 % (zwei Kerne, Hintergrundlast).

### Gespräche schreiben (verbindlich seit 2.23)

Jedes Gespräch muss die Regeln R1–R15 in `tests/dialog_quality.test.ts` bestehen; sie laufen mit `npm test`. Die
ersten zehn in Kürze (R11–R15 stehen im nächsten Abschnitt):

- Der Text setzt nichts über die Spielfigur voraus: keine Handlung, kein Weg, keine Herkunft, keine ungesagte Antwort.
  Will eine Figur etwas wissen, bekommt die Spielfigur Antworten zur Auswahl.
- Im ersten Gespräch nennt die Figur ihren Namen; höchstens acht Antworten; keine Antwort nennt Unbekannte.
- Regieanweisungen stehen in runden Klammern (werden kursiv dargestellt) und beschreiben nur die Figur.
- Ein Knoten, ein Sprecher: fremde Sprecher über `speaker: '<npc>'` am Knoten. Der Einstieg in eine solche Szene
  braucht `{ withNpcs: [...] }` mit allen Sprechern – die Szene findet nur statt, wenn sie da sind.
- Begrüßungen, die einen Ort voraussetzen, hängen an `{ npcAt: '<Knoten>' }` (auch `camp.f*`), nicht an `hour`.
- Stimmung festlegen (`mood`) statt schätzen lassen; bei neuen Gesprächen `plainMood: true` setzen.
- Sagt ein Text „alle sind da“ oder „abends am Feuer“, die Tagespläne gegen die Wegzeiten prüfen
  (`tests/feuerrunde.test.ts`; Figuren gehen 1,35 m/s, eine Spielminute dauert eine Sekunde).
- Sitzplätze ohne Lehne im Freien: Navigationsknoten mit `y: 0.45, swivel: true` und Requisit `log_seat`.

### Tagespläne, Begrüßungen und Zurufe (verbindlich seit 2.24)

Die Uhr läuft sechzigmal so schnell wie die Beine: Eine Spielminute dauert eine Sekunde, Figuren gehen 1,35 m/s.
Quer durchs Dorf ist es eine Spielstunde, nach Lindenbruch fast zwei. Alles, was Texte über Ort und Zeit sagen,
muss dazu passen – die folgenden Regeln laufen als Tests mit `npm test`.

- **Tagesplan** (`tests/tagesplaene.test.ts`): Jeder Weg existiert; wer irgendwo hingeht, kommt an und bleibt
  mindestens 20 Spielminuten; niemand ist länger als gut zwei Stunden am Stück unterwegs; zwei Figuren stehen nie
  auf demselben Fleck (auch keine feste Figur auf dem Punkt einer fremden Runde); gesessen wird nur auf Sitzen.
  Wegzeiten ausgeben: `npx tsx` mit dem Wegenetz wie im Test (`buildRegionNavGraph`, `findPath`).
- **Der simulierte Tag** (`tests/tageslauf_sim.test.ts`): Der Test lässt alle Bewohner zwei Spieltage mit der echten
  Bewegungslogik laufen (ohne Bild, unter einer Sekunde Rechenzeit) und prüft Ankunft, Aufenthalt, Abstand, das
  Feuer am Abend und die Tagesläufe nach der Geschichte. Neue gemeinsame Szenen („alle sind da“) dort eintragen.
- **Aussagen über Aufenthaltsorte** („vormittags Markt“) stehen in der Tabelle `CLAIMS` desselben Tests – neue
  Aussage, neue Zeile. `debug.setTime()` setzt Figuren an ihren Platz und beweist deshalb nicht, dass sie ihn zu Fuß
  erreichen.
- **Runden** (`wander`): Die Figur pausiert nur an den Punkten und weicht besetzten Punkten aus. Auf einer Runde gilt
  der zuletzt erreichte Punkt als Ort, auch unterwegs zwischen zwei Punkten (`NpcSystem.placeOf`).
- **Begrüßungen aller Figuren** (`tests/dialog_quality.test.ts`, R11–R14): In Einstiegs- und Rückfrage-Knoten
  („hub“) hängt alles, was Ort, Tätigkeit oder Sitzplatz voraussetzt, an `npcAt`; die letzte Variante ist ohne
  Ortsbedingung und gilt unterwegs. `hour` allein nur für reine Zeitaussagen („Spät geworden“). Jeder Ort in
  `npcAt` muss im Tagesplan der Figur vorkommen.
- **Tiefere Knoten** (R15): Dasselbe gilt nach der Begrüßung. Ein Knoten gilt als „ohne Ort erreichbar“, wenn vom
  Einstieg ein Weg über Antworten ohne `npcAt`/`withNpcs` hinführt; dort stehen Sitzplatz, Feuer, Arbeit am Platz und
  das Rathaus nur in einer Textvariante mit `npcAt`, gefolgt von einer Fassung für überall. Regieanweisungen
  beschreiben dann nur, was die Figur überall tun kann („hält inne“, „zählt dir die Münzen in die Hand“).
- **Kleine Fenster:** Unterstützt sind 1280×720, 1024×600 und 960×540. Unter 980 px Breite bleibt der Handel
  dreispaltig (gestapelt erst unter 861 px); unter 680 px Höhe sind Kopf und Fuß der Heldenerstellung und das
  Detailfeld des Handels knapper. Keine Prozentwerte für `max-height` in Rasterzeilen mit Höhe „auto“ – die Zeile
  wird sonst so hoch wie der ganze Inhalt.
- **Antworten der Spielfigur** unterstellen nichts: keine Stimmung („Du wirkst bedrückt“), kein Vorwissen („Ich hab
  gehört …“), kein früheres Treffen („diesmal“). Stattdessen fragen – die Figur erzählt von sich aus. Antworten, die
  Wissen brauchen, bekommen `{ visited: 'dlg.<npc>.<knoten>' }` oder ein Flag.
- **Handlungen am Ort:** Was eine Werkstatt braucht (schmieden, kochen, Dinge im Laden zeigen), bekommt `npcAt`;
  ohne Ort sagt die Figur, wohin man kommen soll. Handel und das Übergeben von Dingen gehen überall.
- **Zurufe** (`tests/zurufe.test.ts`): Ein Zuruf setzt nur voraus, was seine Filter sicherstellen – `at` (Ort,
  auch `hamlet.meadow*`), `hour` (Stunden, über Mitternacht möglich), `walking`, `activity`, `place`, `when`. Jede
  Figur hat an jedem Aufenthaltsort mindestens zwei passende Zurufe.
- **Zwei Formen:** Anreden und Bezeichnungen der Spielfigur als `{Landsmann|Landsfrau}` schreiben (gewählt nach
  Körperbau). Volk neben dem Namen über `raceLabel()`, Klasse und Hintergrund über `nameF`.
- Tests, die Aufträge über die echten Gespräche durchspielen, stellen die Figur mit `atWork(npc)` aus
  `tests/helpers/scene.ts` an ihren Arbeitsplatz.

### Werkzeuge zur Fehlersuche
- **Leistungstest:** Einstellungen → Grafik → „Leistungstest – Starten“ (nur im Hauptmenü) oder in der Konsole
  `await window.__game.debug.benchmark({ split: true })`.
- Konsole: `window.__game.debug` – u. a. `teleport(bereich, x, z)`, `setTime(minute)`, `perf(true)`,
  `loseContext(ms)`, `frameCap()`, `npc(id)`, `flag(name)`.
- Adresse: `?quality=low|medium|high` (Startstufe), `?atlas=0` (Bau-Atlas aus, Bildvergleich).
- Prüfseiten in `dev/` (Figuren, Köpfe, Körper, Kreaturen, Gebäude, Requisiten, Natur, Dialogkamera, Oberfläche,
  Wetter, Leistung).

## 6. Bewusst offen

- **Braucht weitere Rechner:** Leistung auf schwächeren Grafikkarten (gemessen ist eine RTX 5060 Ti); ein echter
  Controller (geprüft mit vorgetäuschtem Gamepad); **Firefox und Safari** (alle Prüfungen liefen in Chromium; ohne
  `WEBGL_multi_draw` zeichnet das Spiel die statischen Zellen einzeln); Klang nach Gehör.
- **Figuren:** Lange Roben und Kleider folgen starr den Beinen, bei großen Schritten kommen Stiefel und Knie durch. Die Arbeit
  daran ist pausiert; Befund und Lösungsweg stehen in [`docs/PLAN_ROBEN.md`](PLAN_ROBEN.md).
- **Inhalt:** Hohenstein als zweites Gebiet ist erzählerisch vorbereitet („Antwort aus dem Archiv“), das Spiel lädt
  bisher eine Region. Die Gefährten gehen nicht sichtbar mit in den Stollen; die acht Wachen des fünften Ausgangs
  sind nicht als einzelne Nächte spielbar; sichtbare Folgen dieses Ausgangs im Dorf (Liste an der Ratstür,
  Dorfbewohner am Feuer der Gefährten) fehlen.
- **Bedienung:** Gespräche, Menüs, Inventar und Handel gehen mit dem Controller; Heldenbogen, Tagebuch, Karte und
  Einstellungen brauchen die Maus. Keine Touch-Bedienung (Mobilgeräte sind nicht spielbar). Bei 960×540 verdeckt
  das Gesprächsfenster die sprechende Figur teilweise; kleinere Fenster sind ungeprüft.
- **Gespräche:** Was Figuren wann wissen, ist außerhalb der ersten Gespräche nicht durch eine Regel abgesichert;
  die älteren Gespräche sind nach den Regeln R1–R15 geprüft, aber nicht Satz für Satz neu gelesen.
- **Leistung:** Auf schwachen Zweikern-CPUs bleiben Silberstollen und Taverne CPU-gebunden (≈ 26–35 Bilder/s,
  gemessen zum Stand 2.1.0).
- **Pflege:** `src/game.ts` hat rund 3 700 Zeilen und sollte vor einer zweiten Region aufgeteilt werden.
- **Tests unter Last:** Viele Tests haben die Standardgrenze von 5 s. Laufen nebenher mehrere Testläufe oder Builds, können einzelne
  daran scheitern („Test timed out“). Dann `npm test` ohne Nebenlast wiederholen (rund 30 s auf vier Kernen).
- Spielstände liegen im Browser; wer den Browserspeicher löscht, verliert sie (Export als Sicherung).

## 7. Empfohlene nächste Schritte

Die vollständige, begründete Liste steht in [`docs/FAHRPLAN.md`](FAHRPLAN.md). In Kürze:

| Reihenfolge | Vorhaben |
|---|---|
| 1 | Entscheidung über Etappe 3 ([`docs/PLAN_AAA.md`](PLAN_AAA.md)); Leistungstest auf schwächerer Hardware, Firefox und Safari, echter Controller, Klang anhören |
| 2 | Ältere Gespräche inhaltlich gegenlesen: wer weiß was, und ab wann |
| 3 | Lange Roben und Kleider als Stoff ([`docs/PLAN_ROBEN.md`](PLAN_ROBEN.md)) |
| 4 | Die Gefährten weiter ins Spiel holen: Begleitung in den Stollen, spielbare Wachen, Folgen des fünften Ausgangs im Dorf |
| 5 | Klang: Raumhall, Schritte je Untergrund, Motive je Ort |
| strategisch | Hohenstein als zweite Region; davor `src/game.ts` aufteilen |

## 8. Lizenzen

Quellcode für dieses Projekt erstellt. Schriften Bricolage Grotesque (`src/ui/fonts/`) und Alegreya (über `@fontsource`): SIL Open Font License.
three.js: MIT-Lizenz.
