> **Rohnotizen aus der laufenden Arbeit an 2.23.0 und 2.24.0** – unverändert übernommen, nur Pfade neutralisiert
> (`$S` und `<ARBEITSORDNER>` meinen den Arbeitsordner der Sitzung, `<Ordner des Nutzers>` den Lieferordner).
> Die Notizen halten **Zwischenstände** fest: Pläne, die später geändert wurden (etwa Thorgrims Mittagsgang, der in
> der Endfassung ganz entfällt), stehen hier noch im alten Stand. Maßgeblich sind `CHANGELOG.md` und
> `docs/PRUEFBERICHT.md` im Projekt. Für die Runden davor gibt es keine eigenen Notizdateien; ihr Verlauf steht in
> `../ARBEITSPROTOKOLL.md`.

# Arbeitsnotizen 2.23.0 – strenge Prüfung von Gesprächen und Darstellung (Nutzer: „Dialoge verwirrend, Aktionen werden im
# Anfangsdialog vorausgesetzt, Allanon hat seinen Namen erst im Dialog – No-Go“)

## Regeln (werden als Tests festgeschrieben: tests/dialog_quality.test.ts)
R1 NPC-Text erzählt nie, was die Spielfigur tut/getan hat/woher sie kommt (kein „du“ als Subjekt in Regieanweisungen,
   kein „Halt kurz … Danke“, kein „Du kommst vom Markt“), außer es ist Spielstand (Flag/Quest) oder gerade gewählt.
R2 Erstes Gespräch: Figur nennt ihren Namen; klare Vorstellung; höchstens 6 Optionen.
R3 Namensschild = Sprecher: Szenen mit mehreren nutzen `speaker` am Knoten (kein „MILO (…):“ im Text).
R4 Text passt ins Feld: Länge je Knoten begrenzt (Grenze festlegen, Überlange teilen).
R5 Begrüßungen, die einen Ort voraussetzen, hängen an `npcAt` (nicht an `hour`).
R6 Szenen mit mehreren nur, wenn die Beteiligten da sind: `withNpcs`.
R7 Name vor dem Gespräch sichtbar (Prompt „Mit <Name> sprechen“).
R8 Optionen der Spielfigur behaupten nichts, was nicht Spielstand ist oder vom NPC im selben Knoten gesagt wurde.

## Schon erledigt (Quelltext, noch ungebaut/ungetestet)
- types: DialogNode.speaker, Condition npcAt / withNpcs; conditions.ts setDialogScene({place, near})
- game.ts: Prompt immer mit Namen; talkTo setzt Szene; aimDialogAt/followSpeaker/speakerOf; dialogUI nutzt Sprecher
- ui/dialog.ts: stageFlags/stageHtml (Regieanweisungen kursiv, .dlg__stage); mood.ts: „allein“/„wischt sich“ entfernt
- npcs.ts: Abendzeiten so, dass alle sieben 19:08–21:30 am Feuer sitzen (Pelaios kam vorher erst 22:29!);
  Yaevis-Wache zusätzlich Eintrag at 0; Allanon bedingte Einträge 7/10.75/13.5; Milo camp.gate 17.25
- Werkzeuge: $S/tools/walk.ts (Wegzeiten), $S/tools/audit_dlg.py (Muster-Suche)

## Offen
- Dialoge der sieben umschreiben (intro/start/hub + Stellen mit Voraussetzungen), Rat/Wache je Sprecher teilen
  (speaker), Szenen an withNpcs binden (q_company welcome, council, vigil) mit Vertröstung
- Tests: dialog_quality.test.ts (Regeln), Feuerfenster-Test (Wegzeiten), bestehende Tests anpassen
  (gefaehrten_quests council/vigil Namen, folgeauftraege „Weiter zuhören“, schedule Allanon/Yaevis-Zeiten)
- Browser: erste Begegnung mit allen sieben (Prompt + Intro), Rat mit Sprecherwechsel, Feuer um 20 Uhr ohne Zeitsprung
- Doku 2.23.0, e2e, Auslieferung (wie immer: zip, standalone, ABNAHME, GEFAEHRTEN in Ordner des Nutzers)

## Stand (nach Umschreiben)
- Dialoge der sieben umgeschrieben (intro/start mit npcAt, Szenen mit speaker + withNpcs, Vertröstungen), Hilde/Alma/Oswin
  und 13 Klatsch-Optionen (met.<npc>) korrigiert; tests/dialog_quality.test.ts (R1–R10) und tests/feuerrunde.test.ts grün;
  gesamt 1123 Tests. CSS: Textfeld 0.255 vh, .dlg__stage kursiv.
- Noch: Questtexte/Marker „abends“ → Zeitfenster, Build, Browser-Proben (erste Begegnung Prompt+Intro; Rat mit
  Sprecherwechsel OHNE Zeitsprung-Trick: Zeit auf 19:45 setzen schnappt alle an ihre Plätze – zusätzlich einmal echt
  ab 18:50 laufen lassen), e2e, Doku (CHANGELOG 2.23.0, README, FAHRPLAN, UEBERGABE, ABNAHME, GEFAEHRTEN, PRUEFBERICHT),
  Version 2.23.0, Auslieferung.

## Stand kurz vor Auslieferung 2.23.0
- Zusätzlich: Sitzklötze am Feuer (log_seat, camp.f* y 0.45 swivel, Tätigkeit sit), turnTo/endTalk-Rückdrehen,
  nähere Kamera für entfernte Sprecher (dialogCamera shot d>3.2), plainMood bei den sieben + hilde/alma/brakk,
  Lionora-Intro mit „eine von den sieben“. Tests 1123/57 grün, Build fertig, Proben ok.
- Läuft: e2e low/high + standalone (Logs $S/e2e_low.log, e2e_high.log, standalone_223.log). Danach Platzhalter
  E2E_LOW/E2E_HIGH/STANDALONE in docs/PRUEFBERICHT.md ersetzen, snap223 + zip + SendUserFile + commit in
  <Ordner des Nutzers>/ (zip, standalone, ABNAHME_2.23.0.md, GEFAEHRTEN_2.23.0.md).

# 2.24.0 – globale strenge Nachprüfung (Auftrag: „nochmal strenge globale nachprüfung und nachbesserung“)
2.23.0 ist ausgeliefert (Ordner des Nutzers). Plan 2.24: (A) Tagespläne ALLER NPCs gegen Wegzeiten (kommt nie an /
bleibt <15 min / zwei am selben Knoten / Tätigkeit passt nicht zum Knoten), (B) Begrüßungen aller NPCs (erstes +
Wiedersehen; hour-Varianten gegen Aufenthaltsort), (C) Questtexte mit Zeit-/Ortsangaben gegen Tagespläne,
(D) Oberfläche: abgeschnittene Texte in allen Fenstern (Probe) + Bildschirmfotos, (E) Typografie-Lint aller Texte,
(F) Befunde beheben, Regeln als Tests, Doku, e2e, ausliefern wie immer.

## 2.24 Stand A (Tagespläne) – ERLEDIGT im Quelltext
- Engine: npcs.ts `roundNode` + `placeOf(n)` (Runde zählt auch unterwegs als Ort), Runden pausieren nur am Punkt und
  weichen besetzten Punkten aus (`occupied`), snapAll nimmt freien Punkt; game.ts nutzt placeOf (Gespräch + Zurufe);
  conditions.ts `placeMatches`, `hourIn`; Zurufe: Filter `at`, `hour`, `walking` (BarkDef + BarkSystem, BarkNpc.place/walking).
- Welt: nav market.stall1_front, market.stall2_front, market.bench (Sitz), mill.rest (Sitz) + Prop mill.seat (log_seat),
  hamlet.bench jetzt Sitz auf der Rundbank (y .47 swivel), hamlet.linden (Allanon), stable.corner, smithy.corner.
- Pläne: rosa stall1_front 8:45; thorgrim Mittag 11:30–13:15; brakka 18:00 smithy.yard, 18:45 Krug; mirella nachmittags
  herb_garden (kein Lichtungsgang mehr); elinor Friedhof 15:30; wendel Mittag mill.rest; hilde 7:45 market.stall2
  (Tuchstand!) bis 12:30; brakk sitzt auf Lindenbank, Runde mittags mit smithy.front; thorwall ohne camp.store;
  tibba 8:30 Markt; pelaios 11:00 Markt; milo 8:45 Runde (stall2_front), 13:00 Lager, 17:15 direkt camp.f6;
  allanon hamlet.linden; till 18:00 market.bench (sit).
- Test: tests/tagesplaene.test.ts (T1–T5, grün).
## 2.24 noch offen
- B: Begrüßungen alter Dialoge auf npcAt (Liste in der Zusammenfassung + eigene Durchsicht: berthold, rosa, oswin,
  thorgrim, brakka, mirella, elinor, aldric, tilda, wendel, ida, pip, vex, rhogar, jasper, marek, alma, brakk, gundula,
  hilde, ruprecht, till), neutrale Standardtexte, voraussetzende Optionen; Test: hour-only nur mit Liste.
- Zurufe (barks.ts) mit at/hour/activity richten (Liste: berthold „nur herein“, rosa Eintopf, oswin Geschlossen,
  thorgrim Feierabend, tilda Hacken, elinor Andacht, hilde Tuch, alma Herde, brakk Linde/Wegkreuz/Krug, thorwall,
  pelaios, milo, lionora, allanon, gundula, ruprecht (Meiler kalt!), jasper, till Brunnen) + Test tests/zurufe.test.ts.
- Texte: Tilda „Mittags kommt er zum Essen heim“, Vex „sitzt an der Brücke“→steht (rosa.ts, pip.ts), Tibba relations
  „Sitzt nachmittags“→steht?, Milo-Hinweis „nachmittags im Lager“ (quests.ts + thorwall.ts:100), Mirella-Kommentar.
- D/E: Oberfläche (abgeschnittene Texte), Typografie-Lint; dann Build, Proben, e2e, Doku, 2.24.0 ausliefern.

## 2.24 Stand B (Gespräche/Zurufe) – ERLEDIGT im Quelltext, 1142 Tests grün (59 Dateien)
- Skripte: $S/tools/fix224_a..e.py, fix224_barks.py, fix224_barks2.py (alle angewandt), edit.py (Helfer F.rep)
- Alle alten Dialoge: Begrüßungen an npcAt (Konstanten AT_* je Datei), neutrale Variante für unterwegs; Optionen ohne
  Unterstellung (berthold „Wie laufen die Geschäfte im Krug?“, aldric „Was beschäftigt den Vorsteher …“, ida „Wie steht
  es um deinen Hof“/„Auf dem Hofweg steht ein Karren …“, elinor „Ist an der Alten Warte wieder Ruhe eingekehrt“,
  vex, tilda Rücken, mainStory Aldric „Was hält dich nachts trotzdem wach?“); Aldric-Begrüßung widersprach Hauptgeschichte.
- Ortsgebundene Handlungen: Thorgrim Radbeschlag nur am Amboss (sonst Auskunft), Rosa kocht/kostet nur am Herd,
  Oswin Maschine/Regal/Schlösser nur im Laden, Wendel Mühlstein nur an der Mühle.
- Anrede nach Körperbau: `{Landsmann|Landsfrau}` (systems/dialog.ts genderForm; game.ts auch für Zurufe).
- Zurufe: at/hour/walking gesetzt, neue ortsgebundene Zurufe; tests/zurufe.test.ts.
- Tests: tests/tagesplaene.test.ts, tests/zurufe.test.ts, dialog_quality R11–R14, tests/helpers/scene.ts (atWork),
  e2e-Texte angepasst (Zeilen 399, 487, 618).
## Noch offen 2.24
- Restliche Antwortlisten gegenlesen (ida, pip, vex, rhogar, jasper, marek, alma, brakk, gundula, hilde, ruprecht, till)
  mit `npx tsx $S/tools/opts2.ts <npc…>`; Texte: Tibba relations „Sitzt nachmittags“, Milo-Hinweis quests.ts +
  thorwall.ts:100 („nachmittags im Lager“ → „Lager und Brücke“).
- D/E: Oberfläche (abgeschnittene Texte) proben, Typografie-Lint; Build; Browser-Proben (neue Sitzplätze: Lindenbank,
  Marktbank, Mühlklotz; Stand-Kundenplätze; Runden ohne Überlappung; Begrüßung unterwegs); e2e; Doku; 2.24.0 ausliefern.

## 2.24 – Abschluss (nach Neustart des Arbeitsbereichs)
- Zusätzlich gefunden/behoben: tiefere Gesprächsknoten (R15; Aldric Chronik nur Rathaus → chronicle_away; Milo, Alma, Pelaios, Yaevis, Allanon),
  Handel 960×540 (dreispaltig bis 861 px, Detailfeld knapper, is-refused, Icon skaliert), Heldenerstellung niedrige Fenster,
  Volkskarten 1024×600, HUD-Name 24 Zeichen bei 960 (Umbruch), Handelszeile Grund umbrechen.
- Werkzeuge: tools/deep_cues.ts (<P> [stage]), g224_ui4..8.mjs; Bild docs/bilder/oberflaeche_224.jpg
- Tests: 1162/61. Negativprobe R15 schlägt an (Aldric „Setz dich“, Allanon „setzt sich“).
- Offen bis Auslieferung: e2e low/high + standalone, Platzhalter E2E_LOW/E2E_HIGH/STANDALONE in PRUEFBERICHT + ABNAHME, Paket.
- 2.24.0 AUSGELIEFERT (13.11.2026): zip, standalone, ABNAHME_2.24.0.md, GEFAEHRTEN_2.24.0.md nach <Ordner des Nutzers>/.
  Prüfstand: tsc ok, 1162/61, e2e 32/32 + 31/31, standalone 2.24.0 errors 0.
- Nächster sinnvoller Schritt: ältere Gespräche inhaltlich gegenlesen (wer weiß was, wann), danach Inhalt.
