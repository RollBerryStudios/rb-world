# Werkzeuge

Skripte, mit denen in den Runden 2.2.0 bis 2.24.0 geprüft, ausgewertet und geändert wurde – 114 Dateien, so wie
sie benutzt wurden. Sie sind ein Arbeitsnachweis, kein gepflegtes Werkzeug: Manche sind Einzelproben für genau eine
Frage, und nicht jede passt noch zum heutigen Stand der Inhalte.

## Voraussetzungen, um sie erneut laufen zu lassen

- **Proben (`.mjs`)** brauchen Node.js, Playwright mit Chromium und den gebauten Stand unter `vite preview`. Aufruf
  in der Regel `node <skript> <Adresse> <Ausgabeordner>`, zum Beispiel
  `node g224_ui.mjs http://localhost:4173/ ./ausgabe 960 540`. In `lib.mjs` und in sechs eigenständigen Proben
  (`ab.mjs`, `dialog.mjs`, `figures.mjs`, `settings.mjs`, `shots.mjs`, `standalone.mjs`) ist der Ort von Playwright
  fest eingetragen (`/opt/npm-tools/node_modules/`) und muss angepasst werden.
- **Auswertungen (`.ts`)** laufen mit `npx tsx <skript>` aus dem Projektordner. Sie binden Quelldateien über den
  Pfad `../proj/rollberry-world/src/…` ein; der Projektordner muss also entsprechend neben dem Ordner der Werkzeuge
  liegen, oder die Pfade werden angepasst.
- **Änderungsskripte (`.py`)** sind bereits angewandt. Sie ersetzen genau bezeichnete Textstellen und brechen ab,
  wenn eine Stelle nicht genau einmal vorkommt – ein zweiter Lauf scheitert deshalb mit Absicht. Sie zeigen, welche
  Stellen in welchem Schritt geändert wurden.
- `<ARBEITSORDNER>` steht für den Arbeitsordner der Sitzung, in dem die Skripte lagen.

Die Beschreibung stammt aus dem Kopfkommentar der Datei. Wo es keinen gab, ist sie nachgetragen (mit ° markiert).

## Gemeinsame Helfer

| Datei | Zweck |
|---|---|
| `lib.mjs` | Gemeinsame Helfer für Analyse-Läufe (Chromium, Software-WebGL, feste Auflösung). |
| `shots.mjs` | Analyse-Screenshots: startet das gebaute Spiel in Chromium (Software-WebGL) auf Stufe "Hoch" mit fester Auflösung. |
| `standalone.mjs` | Öffnet die Einzeldatei per file:// und meldet Version und Konsolenfehler. ° |
| `edit.py` | Helfer für exakte, gezählte Ersetzungen in einer Datei; bricht ab, wenn eine Stelle nicht genau einmal vorkommt. ° |
| `dlgedit.py` | Helfer für gezählte Ersetzungen in Gesprächsdateien (Vorläufer von edit.py). ° |
| `grid.py` | Setzt Bilder zu einem Raster zusammen (für docs/bilder). ° |
| `sheet.py` | Setzt Bilder zu einem Kontaktbogen zusammen. ° |

## Proben im Browser – Bild und Figuren

| Datei | Zweck |
|---|---|
| `ab.mjs` | A/B-Vergleich einer Einstellung an festen Standpunkten: je Szene zwei Bilder (aus/an) und der Bildabstand im Median. node ab.mjs <url> <outDir> <settingKey> [szenen,kommagetrennt] |
| `dialog.mjs` | Gesprächsbilder: Schärfentiefe an/aus (gleiche Einstellung), innen und außen. |
| `dlg2.mjs` | Gesprächsbilder mit Berthold, Aldric und Elinor. ° |
| `dlg3.mjs` | Gesprächsbild (Einzelprobe). ° |
| `figures.mjs` | Kontaktbogen der Figuren in der Heldenerschaffung: Ganzkörper und Gesicht für mehrere Völker. |
| `faces.mjs` | Gesichter in der Heldenerschaffung (Ansicht „Gesicht“) für mehrere Völker. |
| `bodies.mjs` | Körperformen in der Heldenerschaffung: vier Klassen (Kleidung), je Ansicht von vorn und schräg. |
| `look.mjs` | Rückansicht des Helden (Umhang), im Stand und im Lauf, sowie ein volles Gesprächsbild. |
| `hats.mjs` | Kopfbedeckungen und Frisuren im Spiel (Einzelprobe). ° |
| `probe1.mjs` | Heldenerschaffung, Ansicht „Gesicht“ (erste Probe). ° |

## Proben im Browser – Oberfläche und Bedienung

| Datei | Zweck |
|---|---|
| `uishots.mjs` | Fenster der Oberfläche im Spiel: Inventar, Heldenbogen, Tagebuch, Karte, Pause, Handel. |
| `hero.mjs` | Heldenvorschau: HUD-Medaillon, Inventar (vor/nach Ablegen des Umhangs), Heldenbogen, Gespräch. |
| `hud2.mjs` | HUD mit Übersichtskarte: zwei Blickrichtungen im Dorf, am Fluss, im Innenraum; Einstellung aus. |
| `minioff.mjs` | Übersichtskarte über die Einstellungen abschalten: verschwindet, Auftrag rückt hoch, Wahl wird gespeichert. |
| `mapshot.mjs` | Bild der Karte. ° |
| `keys.mjs` | Einstellungen im Hauptmenü: Interagieren auf F legen, dann Schleichen auf F (Tausch) |
| `settings.mjs` | Einstellungen im Hauptmenü (Einzelprobe). ° |
| `nav.mjs` | Inventar und Handel mit Pfeiltasten: Auswahl wandert, Eingabe benutzt bzw. kauft. |
| `pad.mjs` | Controller im Browser: Gamepad vortäuschen – Bewegung, Kamera, Menü, Gespräch mit Steuerkreuz und A. |
| `g224_ui.mjs` | 2.24: Oberfläche – abgeschnittene oder überlaufende Texte in allen Fenstern, bei drei Fenstergrößen. |
| `g224_ui2.mjs` | 2.24: Nachprüfung der Oberfläche nach den Korrekturen – Klassenkarten, langer Name im HUD, Einblendung in ganzen Sätzen, Einstellungen/Steuerung/Spielstände – bei 1280×720 und 1024×600. |
| `g224_ui3.mjs` | 2.24: Menüfenster (Spielstände, Einstellungen mit allen Reitern, Steuerung) und die Einblendung zum ersten abgeschlossenen Auftrag – bei 1280×720 und 1024×600. |
| `g224_ui4.mjs` | 2.24: Nachkontrolle – Volkskarten bei 1024×600 und 1280×720, Handelszeile mit langem Grund bei beiden Größen. |
| `g224_ui5.mjs` | 2.24: Nachkontrolle – Heldenerstellung in niedrigen Fenstern (Kopf/Fuß knapper), Tooltip der Volkskarten, sichtbare Einblendung. |
| `g224_ui6.mjs` | 2.24: Menüfenster (Spielstände, Einstellungen mit allen Reitern, Steuerung) bei drei Größen – Klicks über die Seite selbst (elementFromPoint prüft, dass der Knopf wirklich oben liegt), dazu Handel und Einblendung. |
| `g224_ui7.mjs` | 2.24: Handel bei 960×540 nach der letzten Korrektur – „Kaufen“/„Verkaufen“ bei jedem Angebot im Bild? |
| `g224_ui8.mjs` | 2.24: letzte Nachkontrolle – langer Name im HUD und Handel bei 960×540 und 1024×600, auch mit einem Gegenstand, den der Händler nicht nimmt. |

## Proben im Browser – Inhalte und Aufträge

| Datei | Zweck |
|---|---|
| `fishing.mjs` | Angeln am Silberlauf mit Rute. ° |
| `cooking.mjs` | Kochen bei Rosa mit mitgebrachtem Fang. ° |
| `story.mjs` | Vorgeschichte herstellen: Alte Warte erledigt (Amulett im Tempel), Zwergenmauer offen, Hauptgeschichte auf „rest“ |
| `koehler.mjs` | Köhlerei: Ort ansehen, Ruprecht ansprechen, Auftrag annehmen, Zunder (per Spielstand), Meiler entzünden, melden. |
| `koehler2.mjs` | Köhlerei (Einzelprobe). ° |
| `circle.mjs` | Steinkreis, Zollhaus und Kohlelieferung im Browser durchspielen. |
| `circle2.mjs` | Steinkreis, zweiter Lauf (Einzelprobe). ° |
| `oath.mjs` | „Was Hadmar versprach“ im Browser: Ilvara erscheint, drei Pfänder holen, Vertrag erneuern (Ende yielded). |
| `marek.mjs` | Folgen des Vertrags: Marek erscheint, Handel öffnet sich; Kreis halten einmal am Tag. |
| `wagon.mjs` | Salzwagen am Alten Zollhaus (Einzelprobe). ° |
| `salt.mjs` | Symbole im Inventar, „Kreis halten“ vor/nach dem Vertrag und am Folgetag, Auftrag „Salz für das Tal“. |
| `reply.mjs` | Auftrag „Antwort aus dem Archiv“ (Einzelprobe). ° |
| `sweep.mjs` | Nachprüfung der bisher ungeprüften Punkte: zweite Enden, Lesestoff, Kauf und Benutzen, Sperren, Abendplätze, Wagen. |
| `hamlet.mjs` | Weiler Lindenbruch: Ort ansehen, Tagesabläufe, Auftrag q_wool durchspielen, Innenräume. |
| `hamlet3.mjs` | Weiler: Webstuhl im Innenraum, Hildes Weg zum Markt in Echtzeit, Umhang am Helden. |
| `hamlet4.mjs` | Weiler Lindenbruch (Einzelprobe). ° |
| `brakk.mjs` | Hausierer Brakk im Spiel (Einzelprobe zu 2.18). ° |

## Proben im Browser – die sieben Gefährten

| Datei | Zweck |
|---|---|
| `camp.mjs` | Lager der Gefährten: Übersicht, sieben Nahaufnahmen im Gespräch, Nacht, Tagespositionen. |
| `faces7.mjs` | Sieben Gefährten einzeln im Gespräch, jeweils zu einer Stunde, in der sie für sich stehen (Tageslicht). |
| `company.mjs` | Auftrag „Sieben am Feuer“ von Anfang bis Ende. |
| `company2.mjs` | Sieben Gefährten nach dem Spielleitfaden: erste Reaktionen, Themen, Auftrag von Anfang bis Ende, Vertrauensfragen. |
| `lines.mjs` | Sieben Questlinien der Gefährten von Anfang bis Ende (Version 2.20). |
| `verify220.mjs` | Nachprüfung 2.20: zweite Wege und Enden, echtes Lesen, Ratschläge, Preisnachlässe, Rauchkugeln, Kamera im langen Lauf – als Zwerg/Kämpfer. |
| `verify220b.mjs` | Nachprüfung 2.20, Teil 2 (Waldläufer): Schlinge über Naturkunde, Fyra wieder im Lager, Thorwall und Milo gehen zur Brücke. |
| `council.mjs` | Rat am Feuer (2.21): Beginn bei Lionora, mittags Vertröstung, abends die Szene mit allen sieben; dazu Fyra ein/aus. |
| `follow.mjs` | Folgeaufträge aus dem Rat (2.22): Wetterschacht (Milo/Pelaios), Mundloch (Yaevis/Aldric), Jahr dazwischen (Lionora/Thorwall/Tibba), Wache der Sieben am Sternenherz, Bericht bei Aldric. |
| `story_sched.mjs` | 2.22: Die Geschichte verändert den Tageslauf – Yaevis’ Nachtwache am Mundloch, Allanon wartet dort vor der Wache. Dazu: Lionoras geteilte Antwort, Aldrics Zeile, Fußspuren aus der Nähe. |
| `prints.mjs` | Spuren am Mundloch (Einzelprobe zu „Wer vor uns da war“). ° |
| `prints2.mjs` | Spuren am Mundloch bei laufendem Auftrag. ° |
| `dbg_pel.mjs` | Pelaios mittags im Lager: Gesprächskamera prüfen (Kopf der Spielfigur verdeckte ihn) + neue Spurmodelle + Schacht |
| `quality.mjs` | 2.23: strenge Prüfung im Spiel – Name vor dem Gespräch, erste Begegnung mit allen sieben, Ortsbegrüßungen, Szene nur mit allen sieben, Sprecherwechsel (Namensschild + Kamera). |
| `fire.mjs` | 2.23: Feuerrunde mit Sitzklötzen, Rat (Stimmungen, Kamera), Thorwall allein → Vertröstung |
| `scene.mjs` | Rat und Wachen: Sprecherwechsel mit näherer Kamera |
| `turn.mjs` | 2.23: Sitzende am Feuer wenden sich dem Gesprächspartner zu (von hinten angesprochen) und drehen sich danach zurück |

## Proben im Browser – Nachprüfung 2.24

| Datei | Zweck |
|---|---|
| `g224_places.mjs` | 2.24: Tagespläne und Begrüßungen im Spiel – Plätze, Sitzen, Begrüßung am Ort und unterwegs, Runden ohne Überlappung. |
| `g224_walk.mjs` | 2.24: unterwegs angesprochen (neutrale Begrüßung), Runden über den Markt ohne Überlappung, Rhogars Nachtstreife. |
| `g224_turn.mjs` | 2.24: im Gehen angesprochen – die Figur dreht sich zur Spielfigur (Bild), neutrale Begrüßung; dazu Schild mit weiblicher Volksform. |

## Auswertungen ohne Browser

| Datei | Zweck |
|---|---|
| `walk.ts` | Wegzeiten zwischen Orten über das Wegenetz. ° |
| `mins.ts` | Wegzeit in Spielminuten zwischen Wegpunkten; Wegpunkte im Umkreis eines Punkts. ° |
| `sched.ts` | Tagespläne der sieben Gefährten ausgeben. ° |
| `sched_all.ts` | Tagespläne aller Figuren mit Wegzeiten. ° |
| `sched_audit.ts` | Tagespläne gegen das Wegenetz prüfen: Ankunft und Aufenthalt. ° |
| `coloc.ts` | Wer steht laut Tagesplan zur selben Zeit am selben Wegpunkt? ° |
| `sim.ts` | Tageslauf mit der echten Bewegungslogik (NpcManager.think) ohne Bild: kommt jeder an, steht jemand in jemandem? |
| `greet.ts` | Listet Begrüßungsvarianten nach ihrer Bedingung (Stunde oder Ort). ° |
| `greet_default.ts` | Listet die Standardbegrüßungen der älteren Gespräche. ° |
| `entry_dump.ts` | Gibt Einstiegs- und Rückfrage-Texte je Figur zum Gegenlesen aus. ° |
| `opts2.ts` | Antworten der zweiten Ebene (Knoten, die vom ersten Gespräch aus erreichbar sind) – zum Gegenlesen auf Voraussetzungen |
| `first.ts` | Erstes Gespräch einer Figur: Text und Antworten. ° |
| `firstnames.ts` | Erstes Gespräch aller Figuren: welche Namen kommen in den Antworten vor? ° |
| `audit_dlg.py` | 2.23: Mustersuche über alle Gespräche nach Stellen, die etwas über die Spielfigur voraussetzen. ° |
| `deep_cues.ts` | 2.24: Tiefere Gesprächsknoten (nicht Begrüßung/Rückfrage): Sätze, die einen Ort, eine Tätigkeit oder etwas Sichtbares voraussetzen, obwohl weder die Textvariante noch alle Wege dorthin an einem Ort hängen. |
| `aldric_chron.ts` | 2.24: spielt Aldrics Frage nach der Chronik an vier Orten durch (Rathaus, Markt, Krug, unterwegs). ° |
| `typo.ts` | Typografie-Lint über alle Texte (Zeichenketten mit Leerzeichen und Buchstaben) in src/data, src/ui, src/game.ts, src/systems |
| `count.ts` | Zählt Zurufe, Figuren und Gespräche. ° |
| `count2.ts` | Zählung (Einzelabfrage). ° |
| `count.test.ts` | Zählung als Vitest-Lauf (Einzelabfrage). ° |
| `bestand.ts` | Bestand des Spiels (Version 2.24.0) – Zahlen für Übergabe und LIESMICH, direkt aus den Daten gezählt |
| `questnames.ts` | Namen, Kurzbeschreibung und Enden aller Aufträge. ° |

## Änderungsskripte (alle angewandt)

| Datei | Zweck |
|---|---|
| `add222.py` | Fügt die Folgeaufträge aus 2.22 in die Gesprächsdateien ein. ° |
| `fix_allanon_milo.py` | 2.23: Neufassung der Gespräche von Allanon und Milo. ° |
| `fix_lionora.py` | 2.23: Neufassung von Lionoras Gespräch. ° |
| `fix_pelaios_lionora.py` | 2.23: Neufassung der Gespräche von Pelaios und Lionora. ° |
| `fix_thorwall.py` | 2.23: Neufassung von Thorwalls Gespräch, Rat und Wachen je Sprecher. ° |
| `fix_yaevis_tibba.py` | 2.23: Neufassung der Gespräche von Yaevis und Tibba. ° |
| `fix224_a.py` | 2.24: Begrüßungen nach Ort – Brakka, Thorgrim und weitere. ° |
| `fix224_b.py` | 2.24: Begrüßungen nach Ort – Mirella, Elinor und weitere. ° |
| `fix224_c.py` | 2.24: Begrüßungen und Antworten – Ida und weitere. ° |
| `fix224_d.py` | 2.24: Begrüßungen und Antworten – Marek und weitere. ° |
| `fix224_e.py` | 2.24: Anrede nach Körperbau der Spielfigur. ° |
| `fix224_f.py` | 2.24: Antworten ohne Vorwissen – Pip und weitere. ° |
| `fix224_g.py` | 2.24: Volk, Klasse und Hintergrund in weiblicher Form. ° |
| `fix224_h.py` | 2.24: tiefere Gesprächsknoten ohne vorausgesetzten Ort (Aldric, Allanon, Alma, Milo, Pelaios, Yaevis). ° |
| `fix224_barks.py` | 2.24: Zurufe an Ort, Stunde und Unterwegssein binden. ° |
| `fix224_barks2.py` | 2.24: zweite Runde Zurufe (Ort, Stunde, Wortlaut). ° |

## Fehlersuche

| Datei | Zweck |
|---|---|
| `dbg.mjs` | Fehlersuche im Spiel (kurzlebige Einzelprobe). ° |
| `dbg2.mjs` | Fehlersuche im Spiel (kurzlebige Einzelprobe). ° |
| `dbg3.mjs` | Fehlersuche im Spiel (kurzlebige Einzelprobe). ° |
| `dbg4.mjs` | Fehlersuche im Spiel (kurzlebige Einzelprobe). ° |
| `dbg5.mjs` | Fehlersuche im Spiel (kurzlebige Einzelprobe). ° |

## Bildbögen und Messung ab 3.0 (`grafik_3x/`)

Diese Werkzeuge sind geprüft (26. Dezember 2026) und für weitere Runden gedacht. Sie brauchen Node.js, Playwright mit Chromium und für die
Bögen Python mit Pillow. Ausgaben landen in `./shots/` des Ordners, aus dem sie gestartet werden.

| Datei | Zweck |
|---|---|
| `lib.mjs` | Browser öffnen, Konsolenfehler sammeln. Seit 3.4 auf der echten Grafikkarte über das installierte Chrome; `RB_SOFTWARE=1` rechnet wie früher in Software |
| `figs.mjs`, `sheet.py` | Prüfseiten aus `dev/` aufnehmen und zu einem Bogen zusammensetzen, zum Beispiel Bildfolgen aus `dev/motion.html` |
| `messung.mjs` | Bildzeit, Aufrufe und Dreiecke in zwölf Szenen, für den Vergleich zweier Fassungen |
| `messung_tabelle.py` | Vergleichstabellen für Änderungsprotokoll und Prüfbericht aus den Messausgaben |
| `start_stufen.mjs` | Einzeldatei per `file://` starten, Fehler und Netzanfragen zählen |
| `spielbilder.mjs` | Bilder aus dem laufenden Spiel |

## Referenzbilder und Messung auf der Grafikkarte ab 3.4 (`referenz/`)

Diese Werkzeuge laufen im installierten Chrome (`RB_KANAL` wählt ein anderes) auf der echten Grafikkarte. `RB_PLAYWRIGHT` nennt
einen Ordner, in dem Playwright installiert ist.

| Datei | Zweck |
|---|---|
| `lib.mjs` | Browser öffnen, neues Spiel, Ort, Uhrzeit, Wetter und Gespräch einstellen, Bild ohne Oberfläche auswerten |
| `referenzbilder.mjs` | zwölf feste Bilder (sechs Orte, vier Gesichter, zwei Nachtszenen) für den Vergleich zweier Fassungen; meldet Konsolenfehler, Netzzugriffe, leere Texturen |
| `messung_gpu.mjs` | Grafikzeit je Szene über den eingebauten Leistungstest, mehrere Fassungen abwechselnd im selben Lauf |

## Bilder der Oberfläche ab 3.5 (`oberflaeche/`)

| Datei | Zweck |
|---|---|
| `ansichten.mjs` | fotografiert alle Menüs, Fenster, Gespräche und Meldungen im laufenden Spiel; einzelne Teile mit `nur=…` |
| `controller.mjs` | führt mit einem vorgetäuschten Controller durch Heldenerschaffung (`a`) und Fenster (`b`) und meldet, was gewählt ist |
| `abschnitt.mjs` | sucht auf dem Prüfstand in 23 Ansichten nach abgeschnittenem Text und Knöpfen außerhalb des Fensters |
