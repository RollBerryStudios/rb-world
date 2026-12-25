# Abnahme – RollBerry World 2.23.0

Stand: 11. November 2026. Dieses Blatt fasst zusammen, was geliefert ist, was geprüft wurde, was offen bleibt und
wie sich der Stand in zehn Minuten selbst nachprüfen lässt. Einzelheiten je Version: `CHANGELOG.md`,
`docs/PRUEFBERICHT.md`; Ausblick: `docs/FAHRPLAN.md`.

## Lieferumfang

| Teil | Inhalt |
|---|---|
| `rollberry-world_2.23.0.zip` | Projekt mit Quelltext, Tests, Dokumentation und fertigem Build (`dist/`) |
| `rollberry-world-standalone_2.23.0.html` | das ganze Spiel in einer Datei, startet per Doppelklick ohne Netz |

## Was seit der Ausgangsfassung (2.1.0) dazugekommen ist

- **Bild:** Umgebungsverdeckung, Schärfentiefe im Gespräch, dichteres Gras (Stufe „Hoch“).
- **Figuren:** größere Köpfe und Augen, Blickkontakt, abfallende Schultern, Umhang als Schulterkragen mit
  Rückenbahn, vollere Haare mit runden Strähnen, Ringellocken, größere Ohren, schmalere Kinnlinie.
- **Oberfläche:** gezeichnete Karte, Übersichtskarte im HUD, Heldenvorschau in Inventar und Heldenbogen, Porträt im
  HUD, Gespräche näher am Gesicht und ohne HUD-Ballast, Gegenstandsbilder mit Tintenrand, frei wählbare
  Tastenbelegung, Controller, Auswahl mit Pfeiltasten in Inventar und Handel.
- **Inhalt:** Hauptgeschichte mit fünf Enden und Chronik, Angeln und Kochen, fünf neue Orte (Köhlerei, Steinkreis,
  Altes Zollhaus, Weiler Lindenbruch, Lager der Gefährten), vier begehbare Häuser, vierzehn neue Figuren (Ruprecht,
  Gundula, Ilvara, Marek, Hilde, Alma, Brakk und die sieben Gefährten), zwei Händler, neun neue Aufträge mit dem
  Bogen „Was Hadmar versprach“, eine tägliche Nebentätigkeit, vier Lesetexte. Bewohner pendeln sichtbar durchs Tal.
- **Vorgegebene Figuren:** Yaevis (Elfe, Waldläuferin, w), Tibba (Gnomin, Hexenmeisterin, w), Thorwall (Zwerg,
  Kleriker, m), Pelaios (Tiefling, Schurke, m), Milo (Halbling, Schurke, m), Lionora (Elfe, Magierin, w), Allanon
  (Mensch, Druide, m) – Aussehen nach den Porträts, Stimme, Gestik und erste Reaktion nach dem Spielleitfaden
  (`docs/GEFAEHRTEN.md`), Lager am Ostufer des Silberlaufs mit der Füchsin Fyra, Auftrag „Sieben am Feuer“.
- **Gefährten als Mittelpunkt:** je eine eigene Questlinie (sieben Aufträge), Rat zu allen übrigen Aufträgen,
  Allanon als erste Begegnung direkt am Startpunkt, gemeinsame Szene von Thorwall und Milo an der Brücke.
- **Hauptgeschichte über die Gefährten:** „Rat am Feuer“ – Lionoras Frage nach dem zweiten Stern, eine Szene mit
  allen sieben, Abmachung und Gaben für den Weg in den Silberstollen.
- **Strenge Prüfung der Gespräche (neu in 2.23):** Name vor dem Gespräch, erste Begegnungen ohne Voraussetzungen,
  ein Sprecher je Schritt (Namensschild und Kamera folgen), Szenen nur mit anwesenden Figuren, Begrüßungen nach
  Ort, Regieanweisungen kursiv abgesetzt, korrigierte Tagesläufe; zehn Gesprächsregeln als Tests.
- **Was der Rat beschloss (2.22):** drei Folgeaufträge (Milo/Pelaios: Wetterschacht; Yaevis/Aldric: Spuren
  am Mundloch; Lionora/Thorwall/Tibba: das Jahr zwischen Sternennacht und Schließen), der Wetterschacht als zweiter
  Zugang zum Stollen, die **Wache der Sieben** als fünfter Ausgang der Hauptgeschichte, Tagespläne, die auf die
  Geschichte reagieren.

## Prüfstand dieser Fassung

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests (`npm test`) | 1123 von 1123 in 57 Suites |
| Browser-Test (`npm run e2e`, Stufe „Niedrig“, Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Mensch) | 31 von 31 |
| Einzeldatei per `file://`, ohne Netz | startet als Version 2.23.0, ohne Konsolenfehler |
| Neue Inhalte | jeder neue Auftrag im Browser von Anfang bis Ende gespielt, bei zwei Enden beide |

Geprüft wurde in Chromium mit Software-Rendering. Bilder zu jeder Stufe liegen unter `docs/bilder/`.

## In zehn Minuten selbst prüfen

1. `rollberry-world-standalone_2.23.0.html` doppelklicken – Hauptmenü erscheint, unten rechts steht 2.23.0.
2. Neues Spiel, Held erschaffen, starten. Oben links das Porträt, oben rechts die runde Übersichtskarte. Wenige
   Schritte voraus steht Allanon auf der Straße. Schon vor dem Gespräch steht sein Name in der Aufforderung („Mit
   Allanon sprechen“). Er stellt sich vor, erklärt, wer die sieben sind, und hat einen eigenen Auftrag (Wolfspfad,
   gleich in der Nähe). Regieanweisungen stehen kursiv.
3. **I** – Inventar mit der eigenen Figur; Pfeiltasten wählen, Eingabe benutzt. **M** – gezeichnete Karte.
4. Berthold im Goldenen Krug ansprechen – das Gesicht ist groß im Bild, die Lebensanzeige blendet aus.
5. Über die Brücke nach Osten, der Straße nach Südosten folgen: Köhlerei (Pfad rechts ab), Altes Zollhaus (an der
   Straße), Steinkreis (Pfad hinter der Köhlerhütte den Hügel hinauf).
6. Vom Startpunkt aus der Weststraße ein Stück nach Westen folgen (Wegweiser links): Weiler Lindenbruch mit Linde,
   Weberei (begehbar, Webstuhl) und Schafweide. Vormittags trifft man Hilde auf dem Markt und Brakk unter der Linde.
7. Über die Brücke, gleich dahinter rechts den Pfad am Fluss entlang: Lager der Gefährten. Abends sitzen sie am
   Feuer, vollzählig von etwa 19:30 bis 21:30 Uhr; tagsüber trifft man Tibba und Pelaios am Markt, Thorwall im Tempel oder in der Schmiede,
   Allanon mittags unter der Linde von Lindenbruch. Thorwall vergibt den Auftrag „Sieben am Feuer“.
8. Einstellungen → Grafik → **Leistungstest** auf dem eigenen Rechner laufen lassen (siehe „Offen“).
9. Falls vorhanden: Controller anschließen, einen Knopf drücken, mit dem linken Stick laufen.

## Offen – braucht deinen Rechner oder andere Browser

| Punkt | Warum hier nicht möglich |
|---|---|
| Leistung auf echter Grafikkarte (Ziel: 60 Bilder/s auf „Hoch“) | in der Prüfumgebung gibt es nur Software-Rendering |
| Echter Controller | geprüft nur mit vorgetäuschtem Gamepad |
| Firefox und Safari | in der Prüfumgebung ist nur Chromium vorhanden |
| Klang nach Gehör | erzeugte Klänge lassen sich hier nicht anhören |

## Offen – bewusst zurückgestellt

| Punkt | Stand |
|---|---|
| Kleidung der Figuren (Ärmel, Faltenwurf), Hände, lange Haare im Fall | nicht begonnen; betrifft den Aufbau aller Gewänder |
| Hohenstein als zweites Gebiet | erzählerisch vorbereitet („Antwort aus dem Archiv“); das Spiel lädt bisher eine Region |
| Bedienung aller Fenster nur mit Controller | Gespräche, Menüs, Inventar und Handel gehen; Heldenbogen, Tagebuch, Karte und Einstellungen brauchen die Maus |
| Aufteilen von `src/game.ts` (rund 3 700 Zeilen) | reine Pflege, ohne Wirkung im Spiel |

## Bekannte Einschränkungen

- Stichproben statt Vollprüfung bei Figuren: gesehen wurden je Schritt vier bis zehn Völker mit männlichem
  Körperbau und Standardfrisur, nicht alle Frisuren, Helme und Gesichtsvorlagen.
- Ältere Spielstände laden; neue Aufträge gelten darin als nicht begonnen. Im Browser wurde das nicht eigens
  nachgespielt, die Bereinigung der Spielstände ist durch Tests abgedeckt.
- Einige Prüfungen der neuen Aufträge setzten Vorbedingungen per Spielstand, statt die ganze Kette am Stück zu
  spielen (jeweils im Prüfbericht vermerkt).
