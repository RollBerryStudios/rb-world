# Abnahme – RollBerry World 3.5.0

Stand: 26. Dezember 2026. Dieses Blatt fasst zusammen, was geliefert ist, was geprüft wurde, was offen bleibt und
wie sich der Stand in zehn Minuten selbst nachprüfen lässt. Einzelheiten je Version: `CHANGELOG.md`,
`docs/PRUEFBERICHT.md`; Ausblick: `docs/FAHRPLAN.md`.

## Lieferumfang

| Teil | Inhalt |
|---|---|
| `spiel/rollberry-world-standalone_3.5.0.html` | das ganze Spiel in einer Datei, startet per Doppelklick ohne Netz; die Fassungen 3.4.0, 3.3.0, 3.2.0, 3.1.0, 3.0.0 und 2.24.0 liegen unverändert daneben |
| `projekt/rollberry-world/` | Quelltext, Tests und Dokumentation; `npm run build` erzeugt `dist/` und dieselbe Einzeldatei |

## Was seit der Ausgangsfassung (2.1.0) dazugekommen ist

- **Neue Oberfläche (neu in 3.5):** Menüs, Gespräche, Anzeige, Heldenerschaffung und alle Fenster neu gebaut: weniger Elemente,
  größere Schrift, keine Rahmen und Zierschriften. Inventar, Held, Tagebuch und Karte wechseln direkt untereinander. Der Kompass ist
  ausgeschaltet und lässt sich unter Einstellungen → Anzeige einschalten. **Behoben:** kurze Tastendrücke am Controller gingen in Menüs
  verloren. Welt, Inhalt und Aufträge sind unverändert. Vergleich: `docs/bilder/oberflaeche_350.jpg`.
- **Licht und Material (3.4):** Metall, Glas, poliertes Holz, Haut und Augen spiegeln ihre Umgebung; Holz, Stein, Putz und
  Gewebe haben eine feine Struktur; neues Pflaster; neue Stufe „Ultra“ mit feineren Schatten, zurückkommendem Licht, Dunst und
  ruhigeren Kanten. **Behoben:** überstrahlte Gesichter in Räumen, Lichtschlitze im Regal hinter Berthold, schwarze Runensteine.
  Modelle, Inhalt und Aufträge sind unverändert. Vergleich: `docs/bilder/licht_340.jpg`.
- **Bewegung (3.3):** Jeder Finger bewegt sich für sich, Hände schließen sich um das, was sie halten; Umhänge
  verhalten sich wie Stoff, lange Haare und Bärte schwingen mit, im Freien auch im Wind. Inhalt, Aufträge und Bedienung
  sind unverändert. **Behoben:** Kinn und Hörner stachen durch Kapuzen. Vergleich: `docs/bilder/bewegung_330.jpg`.
- **Räume, Hände, Requisiten und Gegenstände (3.2):** Möbel, Wände und Böden aller Innenräume, Hände, Waffen und
  Schilde, Marktstände, Brunnen, Wagen und Zäune, Gruft, Stollen und Alte Warte, jedes Gegenstandsmodell und 75 Symbole
  neu geformt; Räume heller und mit Tageszeit. **Behoben:** Rauschen auf der Figur bei naher Kamera, Naht im
  Dielenboden, übergroße Zielmarke, mehrere falsch sitzende Waffen. Inhalt, Aufträge und Bedienung sind unverändert.
  Vergleich: `docs/bilder/raeume_320.jpg`, `docs/bilder/gegenstaende_320.jpg`.
- **Monster und Gebäude (3.1):** Wölfe, Ratten, Goblins, Skelette und Spinnen neu geformt; Gebäude mit
  Fensterlaibungen, behauenen Balken, gemauertem Stein, einzeln gedeckten Dächern, Blumen und Efeu; Tempel und
  Wachturm neu gefasst. **Behoben:** Auf „Niedrig“ schien seit 3.0 die Startanzeige durch das Gelände. Inhalt,
  Aufträge und Bedienung sind unverändert. Vergleich: `docs/bilder/monster_310.jpg`, `docs/bilder/gebaeude_310.jpg`.
- **Neue Gestalt (3.0):** Köpfe modelliert statt zusammengesetzt; Haare und Bärte aus Strähnen; runde
  Schultern, Faltenwurf, Borten, Umhang ohne durchstechende Ärmel; Pferde, Schafe, Hühner und Fuchs neu geformt;
  Bäume, Büsche und Hecken mit Laub; Gebirge, Wolken und Himmel neu; Felsen und Runensteine rund verwittert;
  Gesichter in der Völkerwahl. **Behoben:** Das Bild war in jedem Gespräch rund 1,8-fach in die Breite gezogen.
  Inhalt, Aufträge und Bedienung sind gegenüber 2.24 unverändert. Vergleich: `docs/bilder/vergleich_300.jpg`.
- **Bild:** Umgebungsverdeckung, Schärfentiefe im Gespräch, dichteres Gras (Stufe „Hoch“).
- **Figuren:** größere Köpfe und Augen, Blickkontakt, abfallende Schultern, Umhang als Schulterkragen mit
  Rückenbahn, vollere Haare mit runden Strähnen, Ringellocken, größere Ohren, schmalere Kinnlinie.
- **Oberfläche (bis 3.4, Gestaltung in 3.5 ersetzt):** gezeichnete Karte, Übersichtskarte, Heldenvorschau in Inventar und
  Heldenbogen, Gespräche näher am Gesicht, Gegenstandsbilder mit Tintenrand, frei wählbare Tastenbelegung, Controller, Auswahl mit Pfeiltasten in Inventar und Handel.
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
- **Strenge globale Nachprüfung (2.24):** Tagespläne aller 31 Figuren gegen die wirklichen Wege gerechnet
  und korrigiert; jede Figur hat ihren eigenen Platz (Kundenplätze vor den Marktständen, Lindenbank, Bank am Markt,
  Klotz vor der Mühle); Begrüßungen aller Bewohner nach Ort statt Uhrzeit, mit neutraler Fassung für unterwegs;
  Antworten ohne unterstellte Stimmung oder vorausgesetztes Wissen; Schmieden, Kochen und Ladenthemen nur am Ort;
  Zurufe mit Orts- und Stundenfilter; Anrede und Bezeichnungen nach Körperbau („Landsfrau“, „Hexenmeisterin ·
  Gnomin“, „Zwergin · Kämpferin“); vier Widersprüche zwischen Texten behoben. Auch nach der Begrüßung setzt kein
  Satz mehr einen Ort voraus, an dem die Figur gerade nicht ist (Aldrics Chronik gibt es nur im Rathaus). Kleine
  Fenster: Der Handel ist bei 960×540 benutzbar, die Heldenerstellung zeigt mehr Auswahl, Namen und Vorteile auf
  den Volkskarten und lange Namen im HUD sind vollständig. Regeln als Tests.
- **Strenge Prüfung der Gespräche (2.23):** Name vor dem Gespräch, erste Begegnungen ohne Voraussetzungen,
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
| Unit-Tests (`npm test`) | 1253 von 1253 in 72 Suites |
| Browser-Test (`npm run e2e`, Stufe „Niedrig“, Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Mensch) | 31 von 31 |
| Einzeldatei per `file://`, ohne Netz | startet als Version 3.5.0, ohne Konsolenfehler, ohne Netzwerkzugriff, auf allen vier Stufen |
| Grafikzeit auf einer RTX 5060 Ti, 1440p (Stand 3.4.0, Grafik seither unverändert) | „Hoch“ höchstens 4,2 ms, „Ultra“ höchstens 4,9 ms je Bild in den sechs Messszenen, im Gespräch im Freien bis 7,1 ms (60 Bilder/s erlauben 16,7 ms); „Niedrig“ und „Mittel“ unverändert, „Hoch“ bis 0,2 ms mehr als 3.3.0 |
| Inhalte (Stand 2.24, seither unverändert) | jeder neue Auftrag im Browser von Anfang bis Ende gespielt, bei zwei Enden beide |

Der Browser-Test lief in Chromium mit Software-Rendering, Bilder und Messung im installierten Chrome auf der Grafikkarte. Bilder zu jeder Stufe liegen unter `docs/bilder/`.

## In zehn Minuten selbst prüfen

1. `spiel/rollberry-world-standalone_3.5.0.html` doppelklicken – Hauptmenü erscheint, unten rechts steht 3.5.0. Zum Vergleich der
   Oberfläche die Datei 3.4.0 daneben öffnen. Unter Einstellungen → Grafik „Ultra“ wählen und Berthold im Goldenen Krug ansprechen. Für die
   Bewegung in der Heldenerschaffung lange Haare, Zopf oder langen Bart wählen und im Spiel einen Umhang anlegen, loslaufen,
   anhalten, drehen.
2. Neues Spiel, Held erschaffen (die Völkerkarten zeigen Gesichter; Kopf heranzoomen, Frisuren und Bärte
   durchschalten), starten. Unterwegs auf Laub, Berge, Pferde an der Koppel und Schafe bei Lindenbruch achten. Oben rechts die runde Übersichtskarte, darunter der Auftrag; unten links das Leben. Wenige
   Schritte voraus steht Allanon auf der Straße. Schon vor dem Gespräch steht sein Name in der Aufforderung („Mit
   Allanon sprechen“). Er stellt sich vor, erklärt, wer die sieben sind, und hat einen eigenen Auftrag (Wolfspfad,
   gleich in der Nähe). Regieanweisungen stehen kursiv.
3. **I** – Inventar mit der eigenen Figur; Pfeiltasten wählen, Eingabe benutzt. Im offenen Fenster **C**, **J** und **M** drücken: Held,
   Tagebuch und Karte wechseln, ohne dass sich das Fenster schließt.
4. Berthold im Goldenen Krug ansprechen – das Gesicht ist groß im Bild, die Anzeige blendet aus; links steht der Text, rechts die Antworten, **V** zeigt den Verlauf. Die Frage
   „Wie laufen die Geschäfte im Krug?“ führt zum ersten Auftrag (vorher: „Du siehst besorgt aus“).
4a. Auf dem Markt am Vormittag: Tilda steht hinter dem roten Gemüsestand, Rosa kurz nach neun davor; Hilde steht
   hinter dem blauen Tuchstand, Milo davor. Thorgrim einmal in der Schmiede ansprechen und einmal abends im Krug
   (ab etwa 19:45 Uhr) – die Begrüßung richtet sich nach dem Ort; den Radbeschlag gibt es nur am Amboss.
4b. Fenster auf etwa 960×540 verkleinern, bei Thorgrim „Zeig mir deine Waren“: „Kaufen“ steht im Bild.
   Unter „Verkaufen“ einen Brotlaib anklicken – es stehen nur der Grund („… kauft so etwas nicht an“) und der gesperrte Knopf da.
5. Über die Brücke nach Osten, der Straße nach Südosten folgen: Köhlerei (Pfad rechts ab), Altes Zollhaus (an der
   Straße), Steinkreis (Pfad hinter der Köhlerhütte den Hügel hinauf).
6. Vom Startpunkt aus der Weststraße ein Stück nach Westen folgen (Wegweiser links): Weiler Lindenbruch mit Linde,
   Weberei (begehbar, Webstuhl) und Schafweide. Vormittags trifft man Hilde auf dem Markt; Brakk sitzt von etwa
   8:40 bis 10:15 Uhr auf der Rundbank unter der Linde.
7. Über die Brücke, gleich dahinter rechts den Pfad am Fluss entlang: Lager der Gefährten. Abends sitzen sie am
   Feuer, vollzählig von etwa 19:30 bis 21:30 Uhr; tagsüber trifft man Tibba und Pelaios am Markt, Thorwall im Tempel oder in der Schmiede,
   Allanon mittags unter der Linde von Lindenbruch. Thorwall vergibt den Auftrag „Sieben am Feuer“.
8. Einstellungen → Grafik → **Leistungstest** laufen lassen, vor allem auf einem Rechner mit schwächerer Grafikkarte.
9. Falls vorhanden: Controller anschließen, einen Knopf drücken, mit dem linken Stick laufen.

## Offen – braucht deinen Rechner oder andere Browser

| Punkt | Warum hier nicht möglich |
|---|---|
| Leistung auf schwächeren Grafikkarten | gemessen ist eine RTX 5060 Ti; dort liegt „Hoch“ in 1440p weit über 60 Bildern/s |
| Echter Controller | geprüft nur mit vorgetäuschtem Gamepad |
| Firefox und Safari | in der Prüfumgebung ist nur Chromium vorhanden |
| Klang nach Gehör | erzeugte Klänge lassen sich hier nicht anhören |

## Offen – bewusst zurückgestellt

| Punkt | Stand |
|---|---|
| Lange Roben und Röcke als Stoff | Umhänge und Haare bewegen sich seit 3.3; Roben folgen starr den Beinen, bei großen Schritten kommen Stiefel und Knie durch. Pausiert, Plan: `docs/PLAN_ROBEN.md` |
| Hohenstein als zweites Gebiet | erzählerisch vorbereitet („Antwort aus dem Archiv“); das Spiel lädt bisher eine Region |
| Tasten neu belegen und Namen eintippen mit Controller | alles andere geht seit 3.5 mit ihm, einen Namen liefert der Knopf „Vorschlag“ |
| Aufteilen von `src/game.ts` (rund 3 700 Zeilen) | reine Pflege, ohne Wirkung im Spiel |

## Bekannte Einschränkungen

- Stichproben statt Vollprüfung bei Figuren: gesehen wurden je Schritt vier bis zehn Völker mit männlichem
  Körperbau und Standardfrisur, nicht alle Frisuren, Helme und Gesichtsvorlagen.
- Ältere Spielstände laden; neue Aufträge gelten darin als nicht begonnen. Im Browser wurde das nicht eigens
  nachgespielt, die Bereinigung der Spielstände ist durch Tests abgedeckt.
- Einige Prüfungen der neuen Aufträge setzten Vorbedingungen per Spielstand, statt die ganze Kette am Stück zu
  spielen (jeweils im Prüfbericht vermerkt).
- Fenstergrößen: angesehen sind 1920×1080 im Spiel, dazu 960×540, 1024×640 und 2560×1440 auf dem Prüfstand. Kleiner ist nichts geprüft; bei 960×540 verdeckt
  das Gesprächsfenster die sprechende Figur teilweise.
