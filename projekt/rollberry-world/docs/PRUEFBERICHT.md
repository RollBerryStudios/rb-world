# Prüfbericht – RollBerry World

Dieser Bericht listet ausschließlich Prüfungen, die tatsächlich durchgeführt wurden (Stand: 26. Dezember 2026,
Version 3.5.0). Er ist nach Versionen gegliedert, die neueste zuerst: Jeder Abschnitt nennt die Befunde, die
Prüfungen mit Ergebnis und ausdrücklich das, was **nicht** geprüft oder gemessen wurde. Die Abschnitte ab „Statische Prüfung“ am
Ende beschreiben den Übergabestand 2.1.0 (10. November 2026) mit seinen Messungen auf echter Hardware. Alle
automatischen Browser-Prüfungen bis 3.3.0 liefen in Chromium mit Software-Rendering, seit 3.4.0 kommen Bilder und Messung auf einer
echten Grafikkarte dazu; Firefox und Safari sind bis auf Einzelproben ungetestet.

## Übergabeprüfung (Paket, 10. November 2026)

Das Übergabepaket `rollberry-world.zip` wurde in einem leeren Ordner entpackt und dort ohne vorhandene
Abhängigkeiten geprüft: `npm ci` (48 Pakete, exakt nach `package-lock.json`), `npm run typecheck` ohne Fehler,
`npm test` 852 von 852 bestanden, `npm run build` erzeugt `dist/` und die Einzeldatei; `dist/index.html` ist
identisch mit dem mitgelieferten Build.

## Neue Oberfläche (Version 3.5.0, 26. Dezember 2026)

Anlass: Philips Urteil, die gesamte Oberfläche sei qualitativ nicht annehmbar; verlangt war deutlich besser, einfacher und
minimaler. Welt, Figuren, Texte der Gespräche, Aufträge und Spielstände sind unverändert, bis auf zwei Sätze und einen Tipp, die
vom Stern auf dem Kompass sprachen. Bild: `docs/bilder/oberflaeche_350.jpg` (links 3.4.0, rechts 3.5.0).

**Unterwegs gefunden und behoben**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Controller: Tasten in Menüs und Fenstern ohne Wirkung | in Fenstern zeichnet das Spiel nur fünfmal je Sekunde und fragte den Controller nur dabei ab; kurze Drücke fielen dazwischen | Abfrage bei jedem Bildschirmtakt; nachgestellt mit 160 ms Druck |
| heller Hof um die Figur im Inventar | Hintergrund der Studiobühne im Bild | Figur aus zwei Aufnahmen (schwarz und grau) freigestellt; Test |
| Heldenerschaffung mit dem Controller nicht bedienbar | die Auswahl kam nie in das Fenster; Regler und Auswahllisten schluckten die Tasten | Pfeiltasten bewegen die Auswahl, Regler und Listen reagieren auf links und rechts; mit vorgetäuschtem Controller bis ins Spiel geführt |
| Karte und Entfernung im Silberstollen falsch (auch in 3.4.0) | für Räume ohne eigenes Haus galt der Mittelpunkt des Tals als Standort | Standort ist der Ausgang ins Freie; für alle 15 Innenräume abgefragt |
| Ausrufezeichen über Ratten füllte im Stollen das Bild | feste Größe auch dicht an der Kamera | unter 5 m Abstand kleiner |
| zwei Stapel desselben Gegenstands gleichzeitig markiert | Vergleich nur nach Art des Gegenstands | es wird genau ein Stapel markiert |
| Bei 960×540 lagen „Kaufen“ und „Benutzen“ unter dem Rand | Beschreibung und Knöpfe rollten gemeinsam | nur die Beschreibung rollt, die Knöpfe bleiben stehen; Bild |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1253 von 1253 in 72 Suites, in drei gleichzeitigen Teilen mit `--testTimeout=20000`. Mit der üblichen Grenze von 5 s fiel in zwei Läufen je ein Test wegen der ausgelasteten Maschine durch (`mechanics`, `umhang`); der erste wartet jetzt auf das Ereignis statt auf eine feste Zeit |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 |
| Einzeldatei per `file://` auf allen vier Stufen | startet als 3.5.0, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Bilder aller Ansichten im Spiel, 1920×1080 | Hauptmenü, Erschaffung, Anzeige, Inventar, Held, Tagebuch, Karte, Pause, Spielstände, Einstellungen, Rückfrage, Steuerung, Gespräche mit Berthold und Oswin, Handel, Truhe, Schriftstück, Stufenaufstieg, Ortsbanner, Auftragsmeldung: angesehen |
| Fenstergrößen auf dem Prüfstand `dev/ui.html` | 960×540, 1024×640, 2560×1440: angesehen, bei 960×540 neun Ansichten; lange Listen rollen |
| Suche nach abgeschnittenem Text und Knöpfen außerhalb des Fensters | 23 Ansichten bei 960×540, 1024×600 und 1280×720: ohne Befund |
| Tastatur | Menüs, Wechsel mit I, C, J und M, Pause, Gespräch mit Pfeiltasten, Ziffern, V und Esc |
| Controller, vorgetäuscht | Heldenerschaffung von Volk bis Spielstart, Pause, Held mit Stufenaufstieg, Tagebuch, Karte, Einstellungen (Regler, Schalter), Gespräch; Werkzeug `oberflaeche/controller.mjs` |
| CSS-Variablen | keine verwendete Variable ohne Festlegung |

In den ersten Läufen des Browser-Tests fielen drei Prüfungen durch, alle wegen des Tests: Eine suchte die Fähigkeitenliste in der
ausgeblendeten Heldenerschaffung statt im offenen Fenster. Die andere vertrieb das Rudel, bevor die zweimal je Sekunde laufende
Ortsprüfung den Wolfsbau vermerkt hatte; der Test wartet jetzt darauf.
Die dritte maß die ersten Schritte der Figur nach fester Zeit; mit Software-Rendering auf „Hoch“ kam sie darin nur 0,21 bis 0,28 m weit,
verlangt waren 0,2 m. Jetzt hält der Test die Taste, bis 0,4 m erreicht sind.

**Aufgefallen, nicht geändert:** Im Gespräch fasst sich die eigene Figur manchmal ans Kinn, auch wenn sie ein Schwert hält; die Klinge
ragt dann senkrecht nach oben.

**Nicht geprüft:** echter Controller, Firefox und Safari, Grafikzeit (Licht, Modelle und Nachbearbeitung sind unverändert), Bedienung mit
einem Vorleseprogramm.

## Licht und Material (Version 3.4.0, 26. Dezember 2026)

Anlass: Etappen 1 und 2 aus `docs/PLAN_AAA.md`. Modelle, Inhalt, Spielregeln, Hindernisse und Wege sind unverändert.
Bild: `docs/bilder/licht_340.jpg` (links 3.3.0 auf „Hoch“, rechts 3.4.0 auf „Ultra“).

**Prüfumgebung:** Erstmals liefen Bilder und Messung auf einer echten Grafikkarte (RTX 5060 Ti, 8 GB, Direct3D 11, installiertes
Chrome 159). Der Browser-Test läuft weiter mit Software-Rendering.

**Befunde an der alten Fassung**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Runensteine an der Alten Warte pechschwarz | Chromium 147 und 151 (Fassungen von Playwright) gaben beim Spiegeln einer Textur eine leere Fläche zurück; Chrome 159, Edge 159 und Firefox 153 sind nicht betroffen | anderer Weg beim Auslesen (`texWorker.ts`); Test |
| Gesichter überstrahlen in Innenräumen | das Gesichtslicht hatte eine feste Stärke und kam zum Lampenlicht hinzu | es füllt nur auf, was am Gesicht fehlt (`faceLight.ts`); Test |
| Lichtschlitze im Regal hinter Berthold | Fugen zwischen den Brettern der Rückwand | dunkle Lage hinter den Brettern (`furniture.ts`); Test |
| waagrechte Kante auf der goldenen Sonne im Tempel | die Unterseite der Lichtbahn aus dem Altarfenster schnitt durch die Scheibe | Lichtbahn dort ohne Unterseite; Test |
| weißes Rechteck unter der Decke der Taverne | freies Ende einer Trennwand zeigte Putz | Pfosten an den Wandenden; Bildvergleich |
| Bierschaum leuchtet | fast weiße Farbe über der Schwelle des Leuchteffekts | dunkleres Cremeweiß; Bildvergleich |

**Unterwegs gefunden und behoben**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Kreuzmuster auf Haut und Putz in den Schatten („Hoch“, auch in 3.3.0) | das Drehmuster der Umgebungsverdeckung passte nicht zum 4 × 4-Glätten | 16 feste Drehungen, jede genau einmal je Fenster (`post/ao.ts`); Test |
| weißer, flimmernder Streifen an der Tür zum Nebenraum im Goldenen Krug (auch in 3.3.0) | Türrahmen und Wandende lagen in derselben Ebene | Rahmen 1 cm vorgesetzt (`interior.ts`); Bildvergleich |
| weißer Spalt über dem Regal hinter Berthold auf „Niedrig“ (seit 3.2.0) | vereinfachte Balken waren um die Fase zu kurz | volle Länge (`plainform.ts`); Test |
| Ecken und Böden auf „Ultra“ falsch verdunkelt | Vorzeichenfehler in der Verdeckung; ebene Böden verdeckten sich selbst | Vorzeichen berichtigt (`post/ultra.ts`); Bildvergleich |
| Stufenwechsel hielt das Bild 3 bis 5 Sekunden an | Shader entstanden vor dem Einschalten der Umgebungsspiegelung und danach ein zweites Mal | Umgebung steht vor dem Übersetzen fest (`world.ts`, `envLight.ts`); Messung unten |
| Nach Start auf „Niedrig“ blieb der Boden auch auf höheren Stufen grob | Bodentexturen entstanden nur einmal beim Start | je Stufe die passende Fassung (`groundTex.ts`); Test |
| Spiegelung in Räumen ohne Lampenlicht, wenn die ersten Bilder ruckelten | Wartezeit bis zur zweiten Aufnahme zählte in Spielzeit | echte Zeit (`envLight.ts`); zwei Bildläufe stimmen auf 0,7 Helligkeitsstufen überein |
| Vögel verschmierten auf „Ultra“ | die Kantenglättung über mehrere Bilder kannte ihre Bewegung nicht | Vögel, Fledermäuse und Falter fast ohne Verlauf (`ambient/materials.ts`); Bildvergleich |
| Halme am Pflasterrand halb durchsichtig | ihre Füße lagen unter der Pflasterfläche | Halme stehen auf den Steinen (`grass.ts`); Test |
| Kettenhemd erst wie Blech, im ersten Anlauf wie Stoff | die Ringe mittelten sich zu einer glatten Fläche | Ringe einzeln mit dunklen Lücken (`character/materials.ts`); Bildvergleich |

Zwei Fehler steckten im Browser-Test selbst, nicht im Spiel: Ein Tastendruck war für schnelle Rechner zu kurz, und die Treppenprüfung lief
in die Sperrzeit des vorigen Raumwechsels. Beide Prüfungen warten jetzt richtig (`e2e/run-e2e.mjs`).

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1251 von 1251 in 71 Suites, davon 25 neu (`tests/licht_3_4.test.ts`, `tests/look_3_3_1_bildfehler.test.ts`) |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32 bestanden |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 bestanden |
| Einzeldatei per `file://` auf allen vier Stufen | startet als 3.4.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Zwölf Referenzbilder alt und neu | „Hoch“ und „Ultra“ vollständig, „Mittel“ und „Niedrig“ je sechs; gleicher Standpunkt, gleiche Uhrzeit, gleiches Wetter |
| Bilder in Bewegung („Ultra“) | Laufen, schnelles Drehen, Regen: keine Nachzieher an Figur, Laternen und Häusern |
| Unabhängige Prüfung | ein zweiter Agent, der nichts gebaut hat, sah zuerst die Bilder und danach den Quelltext; er fand zehn Punkte, darunter den Vorzeichenfehler, den Stillstand beim Stufenwechsel und den groben Boden; neun sind behoben oder verbessert, der zehnte (Kleinigkeiten) steht in Teilen unter „Bekannte Grenzen“. Die Behebungen hat er nicht noch einmal gesehen; sie sind an neuen Bildern und Messungen geprüft |
| Materialien ohne Farbe | in Graustufen klar zu trennen sind Holz, Stein, Plattenmetall, Haar, Fell und dunkler Stoff. Schwach bleiben Haut gegen helle Hemden (Bertholds Arm) und Kettenhemd ab etwa vier Metern |

**Messung** (Grafikzeit je Bild in ms, 2560×1440, eingebauter Leistungstest, Bildratengrenze und dynamische Auflösung aus,
3.3.0 → 3.4.0 abwechselnd im selben Lauf, je Szene der kleinere Median aus zwei Runden)

| Szene | Niedrig | Mittel | Hoch | Ultra (neu) |
|---|---|---|---|---|
| Markt, Mittag | 1,7 → 1,6 | 2,9 → 3,0 | 4,3 → 4,2 | 4,9 |
| Markt, Rundblick | 1,4 → 1,4 | 2,7 → 2,8 | 3,9 → 4,0 | 4,4 |
| Markt, Nacht mit Gewitter | 1,4 → 1,4 | 2,7 → 2,7 | 3,7 → 3,6 | 4,6 |
| Wolfsbau | 0,6 → 0,6 | 1,5 → 1,6 | 2,9 → 3,1 | 3,9 |
| Taverne, abends | 0,7 → 0,7 | 1,4 → 1,4 | 2,0 → 2,0 | 2,9 |
| Silberstollen | 1,9 → 1,8 | 2,4 → 2,4 | 2,7 → 2,9 | 2,8 |

„Ultra“ braucht in diesen Szenen höchstens 4,9 ms. Im Gespräch mit Porträtlicht sind es in Räumen 2,7 bis 3,5 ms, im Freien (Allanon) bis
7,1 ms. Die Vorgabe von 11 ms ist damit in allen gemessenen Fällen eingehalten; auf „Hoch“ kosten Gespräche mit 2,0 bis 3,1 ms so viel wie in 3.3.0.

| Ladezeit und Stufenwechsel (Start auf „Hoch“, Median aus drei Läufen) | 3.3.0 | 3.4.0 |
|---|---|---|
| Seitenaufruf bis Hauptmenü | 8,4 s | 9,0 s |
| „Neues Spiel“ bis spielbar | 4,0 s | 4,0 s |
| längstes Bild beim Wechsel auf „Mittel“ | 0,24 s | 0,26 s |
| längstes Bild beim Wechsel auf „Niedrig“ | 0,16 s | 0,17 s |

Die Karte regelt ihren Takt je nach Last, deshalb liegen 1080p und 1440p fast gleichauf. Vergleichbar sind nur Werte aus demselben Lauf.
Die Grafikzeit wird in Schritten von 0,1 ms gemeldet; Unterschiede in dieser Größe sind Messschwankung.

**Nicht geprüft**

- Andere Grafikkarten als die RTX 5060 Ti, Firefox und Safari, Akkulaufzeit, „Ultra“ mit dynamischer Auflösung.
- Kampf- und Zaubereffekte sowie Kreaturen aus der Nähe auf „Ultra“.

**Bekannte Grenzen**

- Laternen werfen keine Schatten. Ihr Licht scheint deshalb durch Marktstände; auf nassem Pflaster sieht man es auf „Ultra“ am gelben Stand.
- Kettenhemden nehmen aus nächster Nähe die Farbe des Raums an und wirken in holzgetäfelten Räumen bräunlich.
- Ohne Farbe sind Haut und helle Hemden schwer zu unterscheiden (siehe oben). Das gehört zu Etappe 4 (Figuren).
- „Ultra“ meldet beim Übersetzen der Shader rund 40 Warnungen von Direct3D (X3595). Sichtbare Folgen haben sie nicht, die Konsole zeigt keine Fehler.
- Auf „Ultra“ wirkt der Feldweg am Markt grauer als auf „Hoch“, und die Fenster des Tempels leuchten nachts rund 20 % heller.
- Das Gesichtslicht misst die Raumhelligkeit an seinem eigenen Standort, knapp einen Meter vor dem Gesicht.

## Finger, Haare und Umhänge in Bewegung (Version 3.3.0, 26. Dezember 2026)

Anlass: Nach 3.2 waren alle Formen neu, Finger hatten aber feste Posen, Haare und Umhänge waren starr. Inhalt, Spielregeln,
Hindernisse und Wege sind unverändert. Bild: `docs/bilder/bewegung_330.jpg` (links 3.2.0, rechts 3.3.0).

**Befunde an der alten Fassung und unterwegs**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Finger stehen neben dem Griff oder stecken darin | drei Fingerknochen je Hand, feste Posen ohne Bezug zum Gegenstand | 14 Fingerknochen je Hand; der Griff wird aus der gemessenen Dicke gelöst (`hands_grip.ts`); Test über alle Handgrößen und 4,5 bis 32 mm Radius |
| Umhang steht beim Laufen als steife Fläche ab, die Robe sticht hindurch | ein gemeinsamer Winkel für den ganzen Umhang | Stoff aus 5 × 3 bis 5 × 5 Knoten mit Hindernissen (`swing.ts`, `swing_body.ts`); Test |
| Schwanz von Drachenblütigen und Tieflingen sticht durch den Umhang | keine Berücksichtigung | der Stoff liegt einseitig auf dem Schwanz; Test |
| Kinn und Hörner stechen durch die Kapuze, ihre Spitze ist flach und offen | Kapuze kannte nur Hirnschädel, nicht Kinn und Hörner; der oberste Ring blieb offen | Stoff liegt vor dem Kinn, Kuppel oben geschlossen, Platz für Hörner; Bildvergleich an fünf Völkern (Mensch, Zwerg, Ork, Gnom, Tiefling) |
| Umhang bei Drachenblütigen zappelt im Stehen (unterwegs) | Knoten rutschten auf die Unterseite des Schwanzes und wurden zurückgeworfen | dieselbe einseitige Auflage, ohne Rückstoß; Test |
| Pferdeschwanz steht nach dem Anhalten waagrecht ab (unterwegs) | die Glättung ließ die modellierte Biegung nicht zu | Grenze richtet sich nach der modellierten Form; Test |
| Umhang ragt im Liegen als Zipfel nach oben (unterwegs) | Beine drückten den Stoff nach „hinten“, liegend also nach oben | im Liegen zählt nur der Boden; Test |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1226 von 1226 in 69 Suites, davon 13 neu (`tests/look_3_3_bewegung.test.ts`: Griff, Ruhelage, Laufen und Anhalten, Haar und Bart, Durchdringung bei sechs Völkern, Schwanz, Dehnung bei schnellen Drehungen, groben Zeitschritten und Ortswechsel, Liegen, Wind, Hautgewichte) |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32 bestanden |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 bestanden |
| Einzeldatei per `file://` auf allen drei Stufen | startet als 3.3.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Rechenzeit der Simulation (Test in Node, ohne Zeichnen) | 0,06 ms je Bild für eine Figur mit Umhang und langem Haar, 0,02 ms nur mit langem Haar; ferne Figuren rechnen keine Bewegung |
| Sichtprüfung als Bildfolgen | Umhang im Gehen, Laufen, Anhalten, Drehen, Sitzen, Kampf, Sturz, Schlaf und Wind, auch mit Robe und bei Krummzahn, Skeletthauptmann, Drachenblütigem, Tiefling und Zwerg; langes Haar, Pferdeschwanz, Zopf, Haarknoten und Dutt, Bärte geflochten, lang und gegabelt; Griffe an Waffen, Schilden, Stab, Laterne und Werkzeug |

Zwei bestehende Testdateien sind an das neue Skelett angepasst: `tests/look_f2b.test.ts` erwartet 28 statt 6 Fingerknochen und
prüft zusätzlich Eltern und Spiegelbild jeder Haltung; `tests/look_f1.test.ts` lässt bei Haaren auch deren eigene Knochen zu.
Kein Test wurde übersprungen, kein Dreiecks-Grenzwert angehoben. Damit die mittlere Stufe in ihrer alten Grenze bleibt, haben
Schildbügel und Wappeneiche dort etwas weniger Ecken.

**Messung** (beide Einzeldateien abwechselnd auf demselben Rechner, 960×540, Software-Rendering, Median,
nach jedem Bild auf das Ende der Grafikarbeit gewartet)

| Szene | Hoch (ms) | Mittel (ms) | Niedrig (ms) | Dreiecke „Hoch“ / „Niedrig“ (Tsd.) |
|---|---|---|---|---|
| Markt, Mittag | 514 → 524 (+2 %) | 384 → 377 (−2 %) | 156 → 154 (−1 %) | 1443 → 1443 / 524 → 524 |
| Gasse, später Nachmittag | 444 → 452 (+2 %) | 321 → 327 (+2 %) | 141 → 140 (−1 %) | 1012 → 1012 / 407 → 407 |
| Vor dem Tempel | 445 → 443 (±0 %) | 285 → 290 (+2 %) | 121 → 122 (+1 %) | 911 → 911 / 324 → 324 |
| Wald an der Alten Warte | 694 → 711 (+2 %) | 410 → 413 (+1 %) | 147 → 145 (−1 %) | 1246 → 1246 / 346 → 346 |
| Taverne, abends | 328 → 340 (+4 %) | 291 → 294 (+1 %) | 139 → 142 (+2 %) | 402 → 402 / 213 → 213 |
| Laden | 299 → 295 (−1 %) | 268 → 262 (−2 %) | 108 → 109 (+1 %) | 314 → 314 / 108 → 108 |
| Schmiede, abends | 241 → 241 (±0 %) | 222 → 220 (−1 %) | 88 → 88 (±0 %) | 175 → 176 / 67 → 67 |
| Kräuterhütte | 308 → 310 (+1 %) | 270 → 265 (−2 %) | 117 → 116 (−1 %) | 274 → 274 / 117 → 117 |
| Tempel innen | 281 → 287 (+2 %) | 263 → 259 (−2 %) | 108 → 108 (±0 %) | 298 → 298 / 117 → 117 |
| Stollen, Eingang | 278 → 279 (±0 %) | 238 → 238 (±0 %) | 118 → 118 (±0 %) | 417 → 419 / 269 → 271 |
| Stollen, Halle | 294 → 307 (+4 %) | 265 → 261 (−2 %) | 127 → 129 (+2 %) | 491 → 492 / 262 → 266 |
| Gruft | 272 → 274 (+1 %) | 255 → 250 (−2 %) | 113 → 112 (−1 %) | 222 → 222 / 98 → 98 |
| Start bis Menü (s) | 8,4 → 7,8 | 8,1 → 7,9 | 7,8 → 7,9 | |
| Neues Spiel (s) | 2,6 → 2,6 | 2,4 → 2,5 | 1,6 → 1,7 | |

Abweichungen von einigen Prozent sind Messschwankung; mehr Rechenzeit ist nicht nachweisbar. Die Zahlen taugen nur zum
Vergleich der beiden Fassungen, nicht als Bildrate auf echter Hardware. Nach der Messung wurde noch eine Zahl geändert (Abstand
des Umhangs zum Drachenschwanz); Tests und Browser-Durchläufe liefen danach vollständig neu.

**Nicht geprüft**

- **Bildrate auf einer echten Grafikkarte.** Das bleibt der wichtigste offene Punkt.
- Firefox und Safari, ein echter Controller, Klang nach Gehör.
- Nicht jede Frisur ist bei jedem Volk und mit jeder Kopfbedeckung in Bewegung angesehen.

**Bekannt und offen**

- Lange Roben und Kleider folgen weiter starr den Beinen: Bei großen Schritten kommen Stiefel und Knie durch den Rock, beim
  Laufen klafft vorn ein Loch und die Schürze faltet sich in den Schoß (schon in 3.2). Bild: `docs/bilder/roben_ausgangslage_330.jpg`,
  Plan: `docs/PLAN_ROBEN.md`.
- Bei nach vorn gestrecktem Arm bleibt an Kragen und Achsel ein Spalt; Fingernägel haben in äußerster Nahsicht leicht gezackte
  Kanten.

## Räume, Hände, Requisiten und Gegenstände (Version 3.2.0, 26. Dezember 2026)

Anlass: Nach 3.1 stammten Innenräume, Möbel, Hände, Requisiten, Gruft, Stollen, Waffen, Gegenstandsmodelle und Symbole
noch aus der Fassung 2.x. Alle sind neu geformt; Inhalt, Spielregeln, Hindernisse, Lichterzahl und Wege sind unverändert.
Bilder: `docs/bilder/raeume_320.jpg` (links 3.1.0, rechts 3.2.0) und `docs/bilder/gegenstaende_320.jpg`.

**Befunde an der alten Fassung und unterwegs**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Räume dunkel und rotstichig, Möbel kaum zu erkennen | stark getöntes Grundlicht ohne Richtung, zu jeder Uhrzeit gleich | nahezu neutrales Grundlicht nach Uhrzeit, dazu die Sonne als schattenloses Führungslicht (`SkySystem.interiorLight`); Gruft und Stollen bleiben dunkel; Test |
| Spielfigur löst sich in grobes Rauschen auf, wenn eine Wand die Kamera heranzieht | Punktraster (Alpha-Hash) statt Mischung | erst nur Tiefe, dann echte Transparenz (`fadeDepth.ts`); Test |
| Naht quer durch jeden Dielenboden | Bretter mit nur einer Stoßfuge wechselten am Kachelrand den Farbton | ein Ton je durchgehendem Brett; Test, der mit dem alten Fehler nachweislich fehlschlägt |
| Zielmarke als große, flache Raute im Bild | einfarbiger Körper mit fester Größe | geschliffener Bernstein mit dunkler Fassung, nah an der Kamera verkleinert |
| Handaxt ohne sichtbares Blatt, vertauschte Farben am Speer, Unterarm im Rundschild, Riemen der Laute im Hemd | Lage und Umlaufsinn einzelner Teile | neu gebaut (`forge.ts`, `weapons.ts`) |
| Eschenfuchs und Münze der Gefährten passen nicht zur Beschreibung, viele Gegenstände teilen sich ein fremdes Symbol | Platzhalter aus früheren Fassungen | eigene Modelle und 75 neue Symbole; Test: keine zwei Gegenstände mit gleicher Form und Farbe |
| Innenräume zwischenzeitlich 35 bis 55 % teurer als 3.1.0 | alter Boden wurde vor dem neuen gezeichnet, verdeckte Wände vor den Möbeln | Reihenfolge umgedreht: Vorderes zuerst, Verdecktes entfällt in der Tiefenprüfung |
| Stollen zwischenzeitlich deutlich teurer | Räume hinter Fels wurden mitgezeichnet | Sichtlinien über das Raster (`dungeonSight`), im Mittel die Hälfte der Zellen entfällt |
| „Mittel“ und „Niedrig“ zwischenzeitlich bis 44 bzw. 69 % teurer als 3.1.0 (Wald), Räume auf „Niedrig“ bis 60 % | kleine Teile wurden in jeder Entfernung und auf jeder Stufe voll gezeichnet | einfache Zweitformen (`plainform.ts`), Auswahl je Zelle (`staticlod.ts`); jetzt höchstens 35 bzw. 49 %; Tests |
| Teppichmuster verzerrt, Bücher farblos, Kräuter als Keile auf „Niedrig“ (unterwegs) | erste Zweitformen mittelten Farbe und Texturlage | beides kommt unverändert von einem alten Eckpunkt, dazu Grenzen für Form- und Farbabweichung; Test, Bildvergleich in acht Ansichten |
| Licht durch die Fugen des Torbogens auf „Niedrig“ (unterwegs) | vereinfachte Keilsteine | der Bogen behält überall die volle Form |
| Stück eines Waffenständers fehlte in 35 m Entfernung (unterwegs) | Sichtlinien zu grob für einen schmalen Spalt | feinere Strahlen, gerundete Felsecken gelten als offen; Bildvergleich mit und ohne Sichtlinien in 72 Ansichten ohne Abweichung an erreichbaren Stellen |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1213 von 1213 in 68 Suites, davon 23 neu (`tests/look_3_2_haende.test.ts`, `tests/look_3_2_raeume.test.ts`, `tests/look_3_2_zweitformen.test.ts`: Handform, alle Räume, alle Gegenstandsmodelle, alle Symbole, Sichtlinien, Dielen, Raumlicht, Ausblenden der Figur, Zweitformen) |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32 bestanden |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 bestanden |
| Einzeldatei per `file://` auf allen drei Stufen | startet als 3.2.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Sichtprüfung auf „Hoch“ | alle Möbel, Requisiten, Waffen, Gegenstände und Symbole auf den Prüfseiten; im Spiel Taverne mit Obergeschoss, Laden, Schmiede, Kräuterhütte, Tempel, Rathaus, Mahlsteins Haus, Gruft und Stollen; Taverne, Laden, Kräuterhütte, Gruft, Stollen, Markt und Alte Warte auch auf „Niedrig“ |

Ein Test zur Zeichenreihenfolge (`tests/perf2_b.test.ts`) hielt die alte Reihenfolge fest; er erwartet jetzt die neue und
prüft sonst dasselbe. Kein Test wurde übersprungen oder abgeschwächt.

**Geänderte Grenzwerte** – wegen der neuen Hände, nur in der feinsten Stufe (Dreiecke):

| Kreatur | fein, 3.1 → 3.2 |
|---|---|
| Goblins / Anführer | 48 000 / 54 000 → 50 000 / 55 500 |
| Skelette / Hauptmann | 53 000 / 55 000 → 54 500 / 57 000 |

**Messung** (beide Einzeldateien abwechselnd auf demselben Rechner, 960×540, Software-Rendering, Median,
nach jedem Bild auf das Ende der Grafikarbeit gewartet)

| Szene | Hoch (ms) | Mittel (ms) | Niedrig (ms) | Dreiecke „Hoch“ / „Niedrig“ (Tsd.) |
|---|---|---|---|---|
| Markt, Mittag | 491 → 526 (+7 %) | 333 → 370 (+11 %) | 134 → 156 (+16 %) | 1072 → 1443 / 362 → 524 |
| Gasse, später Nachmittag | 437 → 440 (+1 %) | 300 → 322 (+7 %) | 128 → 141 (+10 %) | 813 → 1012 / 305 → 407 |
| Vor dem Tempel | 425 → 434 (+2 %) | 270 → 290 (+7 %) | 111 → 125 (+13 %) | 700 → 911 / 255 → 324 |
| Wald an der Alten Warte | 588 → 700 (+19 %) | 314 → 421 (+34 %) | 110 → 148 (+35 %) | 668 → 1246 / 180 → 346 |
| Taverne, abends | 267 → 332 (+24 %) | 216 → 291 (+35 %) | 106 → 147 (+39 %) | 251 → 402 / 140 → 213 |
| Laden | 281 → 285 (+1 %) | 254 → 266 (+5 %) | 78 → 113 (+45 %) | 121 → 314 / 44 → 108 |
| Schmiede, abends | 256 → 241 (−6 %) | 238 → 221 (−7 %) | 62 → 90 (+45 %) | 62 → 175 / 22 → 67 |
| Kräuterhütte | 301 → 310 (+3 %) | 261 → 267 (+2 %) | 83 → 118 (+42 %) | 134 → 274 / 57 → 117 |
| Tempel innen | 268 → 283 (+6 %) | 247 → 259 (+5 %) | 88 → 110 (+25 %) | 123 → 298 / 50 → 117 |
| Stollen, Eingang | 242 → 262 (+8 %) | 231 → 248 (+7 %) | 98 → 121 (+23 %) | 234 → 417 / 162 → 269 |
| Stollen, Halle | 215 → 292 (+36 %) | 203 → 265 (+31 %) | 90 → 134 (+49 %) | 205 → 501 / 147 → 271 |
| Gruft | 253 → 270 (+7 %) | 234 → 252 (+8 %) | 82 → 113 (+38 %) | 68 → 222 / 30 → 98 |
| Start bis Menü (s) | 6,4 → 8,6 | 6,1 → 8,4 | 6,1 → 8,1 | |
| Neues Spiel (s) | 2,6 → 2,5 | 2,5 → 2,5 | 1,7 → 1,8 | |

Die Zahlen taugen nur zum Vergleich der beiden Fassungen, nicht als Bildrate auf echter Hardware.

**Nicht geprüft**

- **Bildrate auf einer echten Grafikkarte.** Das bleibt der wichtigste offene Punkt; jede Fassung seit 3.0 ist aufwendiger
  geworden.
- Firefox und Safari, ein echter Controller, Klang nach Gehör.
- Die Heldenerschaffung im Browser-Test lief mit zwei von zehn Völkern; Hände sind nicht bei jedem Volk mit jeder Waffe
  angesehen.
- Aufträge und Gespräche sind nicht erneut durchgespielt; ihr Inhalt ist unverändert, die Tests dazu bestehen.

## Monster und Gebäude (Version 3.1.0, 25. Dezember 2026)

Anlass: Nach 3.0 waren Monster und Gebäude die schwächsten Modelle im Spiel. Neu geformt sind alle zwölf Kreaturen und die
Außenseiten aller Gebäude; Inhalt, Spielregeln, Lage, Türen, Hindernisse und Lichter sind unverändert. Bilder:
`docs/bilder/monster_310.jpg` und `docs/bilder/gebaeude_310.jpg` (jeweils oben 3.0.0, unten 3.1.0).

**Befunde an der alten Fassung und unterwegs**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Auf „Niedrig“ steht „RollBerry World wird geladen …“ blass im Gelände (seit 3.0.0) | Gelände und Laub legen im Alphawert den Anteil der Umgebungsverdeckung ab; ohne Nachbearbeitung landete er auf der Zeichenfläche, die Seite schien durch | undurchsichtige Zeichenfläche; Startanzeige wird nach dem Laden entfernt (im Bild geprüft) |
| Große Zehe bei nackten Füßen (Goblins, Halblinge) außen statt innen | Zehenfolge nicht gespiegelt | geformter Fuß mit richtiger Folge (`foot_bare.ts`) |
| Tür des Wachturms steckt in der Mauer | die Mauer läuft unten breiter zu, die Tür saß auf dem oberen Halbmesser | Rahmen vor der Böschung, Blatt in einer Nische |
| Wappenrock des Hauptmanns schwebt | hing an der Hüfte statt am Kettenschoß | sitzt am Kettenschoß |
| Loch im Giebel der Reetdächer (unterwegs) | Rand und Unterseite endeten auf verschiedenen Punkten | gemeinsame Punkte, Unterseite über die ganze Fläche; Test |
| Himmel scheint durch die Ziegelreihen (unterwegs) | Vorderkanten zeigten nach der Lichtrichtung statt nach außen und wurden nicht gezeichnet | Außenrichtung wird eigens angegeben; Test, der mit dem alten Fehler nachweislich fehlschlägt |
| Bogenförmige Störmuster auf fernen Ziegeldächern (unterwegs) | dunkle Reihenkanten, schmaler als ein Bildpunkt | Kanten aufgehellt, dunkle Fuge nur aus der Nähe |
| Weiße Striche in den Fensterläden | helle Wand hinter den Brettfugen | dunkle Lage hinter den Brettern |
| Start zwischenzeitlich 1,2 bis 2 s länger als 3.0.0 | die Gebäude haben gut dreimal so viele Dreiecke (232 000 → 782 000) | Eckpunkte je Bauteil statt in einem Stück zusammengelegt, Felder wiederverwendet; Aufbau der Gebäude 2,0 → 1,2 s bei gleicher Geometrie (Prüfsumme verglichen) |
| „Niedrig“ im Dorf zwischenzeitlich 21 bis 30 % teurer als 3.0.0 | die Nahform begann schon bei 45 m | sie beginnt auf „Niedrig“ bei 32 m und auf „Mittel“ bei 52 m; dazwischen einfache Rahmen, Läden und Geländer |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1190 von 1190 in 65 Suites, davon 12 neu (`tests/look_b1.test.ts`: Wandöffnungen, Dächer ohne Löcher, Balken und Steine, Wechsel von Nah- und Fernform, Zusammenlegen der Eckpunkte) |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Einzeldatei per `file://` auf allen drei Stufen | startet als 3.1.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Sichtprüfung auf „Hoch“ | alle Kreaturen in mehreren Haltungen und die Gebäude auf den Prüfseiten; im Spiel Markt, Taverne, Gasse, Tempel, Turm, Ruine, Zollhaus, Fernsicht, Regenabend sowie Taverne, Tempel, Schmiede, Gruft und Stollen von innen; auf „Niedrig“ und „Mittel“ das Dorf aus der Ferne |

Die Unit-Tests liefen in vier Teilen gleichzeitig. Bei einem früheren Lauf dieser Art überschritten drei rechenintensive
Tests ihre Zeitgrenze von fünf Sekunden, weil zu viele zugleich liefen; mit begrenzter Zahl bestehen sie. Kein Test wurde
übersprungen oder abgeschwächt.

**Geänderte Grenzwerte** – die Obergrenzen für Dreiecke je Kreatur (fern / mittel / fein) sind angehoben, die Tests dazu
laufen weiter. Die Fernform bleibt bei 2 000.

| Kreatur | mittel, 3.0 → 3.1 | fein, 3.0 → 3.1 |
|---|---|---|
| Wolf, Schreckenswolf, Worg | 4 600–4 800 → 9 000 | 12 000 → 28 000 |
| Ratte | 3 600 → 9 000 | 12 000 → 28 000 |
| Spinnen | 4 000 → 9 500 | 12 000 → 37 000 |
| Goblins / Anführer | 8 200 / 9 200 → 12 000 / 14 900 | 16 000 / 18 000 → 48 000 / 54 000 |
| Skelette / Hauptmann | 8 000 / 9 400 → 15 500 | 16 000 / 18 000 → 53 000 / 55 000 |

**Messung** (beide Einzeldateien abwechselnd auf demselben Rechner, 960×540, Software-Rendering, Median aus 16 Bildern,
nach jedem Bild auf das Ende der Grafikarbeit gewartet)

| Szene | Hoch | Mittel | Niedrig | Aufrufe (Hoch) | Dreiecke (Hoch) |
|---|---|---|---|---|---|
| Markt, Mittag | 423 → 488 ms (+15 %) | 306 → 350 ms (+14 %) | 140 → 144 ms (+3 %) | 196 → 196 | 820 k → 1072 k |
| vor dem Laden | 385 → 437 ms (+14 %) | 276 → 319 ms (+16 %) | 122 → 142 ms (+16 %) | 160 → 160 | 607 k → 813 k |
| Tempelwiese | 394 → 426 ms (+8 %) | 257 → 281 ms (+9 %) | 104 → 122 ms (+17 %) | 145 → 145 | 633 k → 700 k |
| Alte Warte im Wald | 600 → 594 ms (−1 %) | 333 → 329 ms (−1 %) | 117 → 118 ms (+1 %) | 157 → 157 | 668 k → 668 k |
| Taverne, abends | 268 → 274 ms (+2 %) | 221 → 224 ms (+1 %) | 113 → 112 ms (−1 %) | 82 → 82 | 252 k → 251 k |
| Start bis Hauptmenü | 6,7 → 6,9 s | 6,5 → 6,6 s | 6,5 → 7,2 s | | |

Die Zahlen taugen nur zum Vergleich der beiden Fassungen, nicht als Bildrate auf echter Hardware.

**Nicht geprüft**

- **Bildrate auf einer echten Grafikkarte.** Das bleibt der wichtigste offene Punkt; 3.1 zeichnet im Dorf mehr Dreiecke als 3.0.
- Firefox und Safari, ein echter Controller, Klang nach Gehör.
- Eine Szene mit mehreren Monstern der feinsten Stufe ist nicht eigens gemessen.
- Die Heldenerschaffung im Browser-Test lief mit zwei von zehn Völkern.
- Aufträge und Gespräche sind nicht erneut durchgespielt; ihr Inhalt ist unverändert, die Tests dazu bestehen.

## Neue Gestalt (Version 3.0.0, 25. Dezember 2026)

Anlass: Inhalt und Oberfläche waren den Modellen voraus. Neu gebaut wurden Köpfe, Haare, Bärte, Kleidung, Tiere, Laub,
Gebirge, Himmel und Felsen; Inhalt und Spielregeln sind unverändert. Bilder: `docs/bilder/vergleich_300.jpg` (dieselben
Stellen in 2.24.0 und 3.0.0) und `docs/bilder/figuren_300.jpg`.

**Befunde an der alten Fassung und unterwegs**

| Befund | Ursache | Behoben durch |
|---|---|---|
| Bild in jedem Gespräch rund 1,8-fach in die Breite gezogen | `setViewOffset` der Gesprächskamera setzte das Seitenverhältnis auf das des Ausschnitts | Seitenverhältnis bleibt; Test in `tests/dialog_camera.test.ts` |
| Pferd oder Schaf steht im Gespräch vor der Kamera | die Kamera kannte nur Figuren als Hindernis | Tiere zählen mit ihrem Radius; Test |
| Ärmel sticht durch den Umhangkragen, bei Gesten bis 87 mm | der Kragen folgte dem Oberarm nur zu 55 %, der Ärmel ganz | gleiche Gewichte über dem Arm, Ärmel liegt darunter enger an; Test in `tests/umhang.test.ts` |
| Blattranken, Narben und Kriegsbemalung versinken stellenweise in der neuen Haut | sie lagen auf der glatten Form, gezeichnet werden aber Dreiecke, die sie überspannen | Bemalung liegt auf den Dreiecken der Haut; Test über alle Zeichnungen in `tests/gesicht.test.ts` |
| Dunkler Fleck unter dem Mundwinkel, Hautreste im offenen Mund | die Mundöffnung war ein Rechteck, die Lippen laufen spitz zu | Öffnung folgt dem Lippenumriss; Test |
| Vollbärte ließen das Kinn frei; Augenwülste der Drachenblütigen lagen auf dem Helm; Spalt vorn an Hutkrempe und Helmrand | Bartlinie saß zu tief; Wulst kannte die Kopfbedeckung nicht; Ring schloss mit zwei verschiedenen Richtungen | Bart beginnt unter der Unterlippe; Wulst entfällt unter Helm, Hut und Kappe; Ringe schließen bündig (im Bild geprüft) |
| Helle Flecken unter der Nase | der Boden der Nasenlöcher schaute beleuchtet hervor | flache, dunkle Mulde |
| Flimmernde Streifen am Torbogen der Alten Warte | Keilsteine und Mauer in derselben Ebene | Mauer 6 bzw. 12 % schmaler |
| Einzelne schwarze oder grelle Bildpunkte | ungültige Werte (NaN) in Normalen und Relief | Shader korrigiert (`shaderFixes.ts`) |
| Umgedrehte Dreiecke an dünnen Beinen von Schaf und Fuchs (Fernform) | Raster zu grob | feineres Raster; Test auf geschlossene Oberfläche |
| Programmstart zwischenzeitlich 8,6 s statt 5,8 s | Köpfe, Laub und Tiere werden beim Laden berechnet | schnellere Berechnung; die Feinform der Tiere entsteht erst nach dem Laden in Zeitscheiben |
| Wald auf „Hoch“ zwischenzeitlich 2,9-mal so teuer wie 2.24 | der Schatten zeichnete alle überlappenden Blattkarten | eigene Schattenform der Bäume, nahe Zellen zuerst |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1178 von 1178 in 64 Suites, davon 16 neu (Tiere, Felsen, Umhang, Gesicht, Gesprächskamera) |
| Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Einzeldatei per `file://` auf allen drei Stufen | startet als 3.0.0, keine Konsolenfehler, keine Netzwerkanfrage |
| Ärmel und Kragen, gerechnet über 6 Völker, 2 Körper, 4 Oberteile, 7 Armhaltungen | fein und mittel: in Ruhe, beim Gehen und seitlich höchstens 1 mm, bei Gesten höchstens 8 mm; bei waagrecht vorgestrecktem Arm schiebt sich der Ärmel vorn weiter heraus |

**Geänderte Grenzwerte in bestehenden Tests** – die Tests laufen weiter, ihre Budgets sind angehoben:

| Budget | 2.24 | 3.0 | Grund |
|---|---|---|---|
| Kopf mit Haaren: fern / mittel / fein (Dreiecke) | 800 / 3 500 / 9 000 | 870 / 6 600 / 29 500 | einzelne Strähnen, modellierter Kopf |
| ganze Figur: mittel / fein | 9 000 / 25 000 | 12 000 / 56 000 | dito; fein sind nur Spielfigur, Gesprächspartner und höchstens zwei Bewohner |
| Baum, volle Stufe (Ecken) | 1 000 | 1 300 | Blattkarten teilen keine Ecken; Dreiecke unverändert begrenzt |
| Baum, Feinstufe (Dreiecke) | 3 600 | 4 000 | dichteres Laub in der Nähe |
| Lidspalte der Augen | 0,85 rad | 0,80 rad | Oberlid liegt leicht auf der Iris |
| Baumreichweite | 400 m | 480 m | Übergang zum Gebirge |

Zwei Tests zu Gesichtsform und Strähnen prüften Kennwerte der alten Bauweise; sie sind durch gleichwertige für die neue
ersetzt.

**Messung** (beide Einzeldateien nacheinander auf demselben Rechner, 960×540, Software-Rendering, Median aus 24 Bildern,
nach jedem Bild auf das Ende der Grafikarbeit gewartet)

| Szene | Hoch | Mittel | Niedrig | Aufrufe (Hoch) | Dreiecke (Hoch) |
|---|---|---|---|---|---|
| Markt, Mittag | 354 → 428 ms (+21 %) | 280 → 316 ms (+13 %) | 128 → 148 ms (+16 %) | 188 → 196 | 620 k → 820 k |
| Koppel, Vormittag | 275 → 418 ms (+52 %) | 188 → 257 ms (+37 %) | 78 → 111 ms (+42 %) | 176 → 158 | 427 k → 730 k |
| Alte Warte im Wald | 293 → 640 ms (+118 %) | 219 → 332 ms (+52 %) | 99 → 123 ms (+24 %) | 145 → 157 | 435 k → 668 k |
| Taverne, abends | 234 → 278 ms (+19 %) | 204 → 230 ms (+13 %) | 113 → 118 ms (+4 %) | 82 → 82 | 159 k → 252 k |
| Start bis Hauptmenü | 5,1 → 6,9 s | 4,9 → 7,5 s | 5,5 → 8,2 s | | |

Die Zahlen taugen nur zum Vergleich der beiden Fassungen. Ohne Grafikkarte wiegen Dreiecke und verdeckte Flächen anders
als mit; daraus lässt sich keine Bildrate auf echter Hardware ableiten.

**Nicht geprüft**

- **Bildrate auf einer echten Grafikkarte.** Ob „Hoch“ auf der Zielhardware 60 Bilder/s hält, ist offen und wegen der
  höheren Kosten wichtiger als zuvor. Auch die Onboard-Messung der Fassung 2.1.0 (Intel Iris 5100) ist nicht wiederholt.
- Firefox und Safari, ein echter Controller, Klang nach Gehör.
- Die Heldenerschaffung im Browser-Test lief mit zwei von zehn Völkern.
- Nicht jede Kombination aus Volk, Frisur, Bart, Kopfbedeckung und Kleidung ist angesehen; die Tests prüfen Budgets und
  Maße, nicht das Aussehen.
- Die fernste Stufe der Figuren (ab 35 m) ist beim Umhang nicht frei von Durchstichen (bis 80 mm bei Gesten).
- Aufträge und Gespräche sind nicht erneut durchgespielt; ihr Inhalt ist unverändert, die Tests dazu bestehen.

## Strenge globale Nachprüfung (Version 2.24.0, 13. November 2026)

Anlass: Die Mängel aus 2.23 betrafen die sieben Gefährten; der Auftrag lautete, alles Übrige nach denselben Maßstäben
zu prüfen und nachzubessern. Geprüft wurden: die Tagespläne aller 31 Figuren gegen das Wegenetz; Begrüßungen,
Rückfragen und sämtliche Antwortlisten der 24 älteren Gespräche (gelesen); alle 255 Zurufe (gelesen); Orts- und
Zeitangaben in Tagebuch, Hinweisen, Gesprächen und Kurzbeschreibungen (gegen die Pläne gerechnet); Anreden und
Bezeichnungen; die Typografie von 4 135 Texten (automatisch); alle tieferen Gesprächsknoten, die ohne Ortsbedingung
erreichbar sind (573 Texte automatisch, 71 Regieanweisungen und Ortsangaben daraus gelesen); die Fenster der
Oberfläche (automatisch, drei Fenstergrößen). Bilder: `docs/bilder/nachpruefung_224.jpg` (Plätze, Zuwenden) und
`docs/bilder/oberflaeche_224.jpg` (Handel und Heldenerstellung bei 960×540, vorher und nachher).

**Ursache der meisten Befunde:** Eine Spielminute dauert eine Sekunde, Figuren gehen 1,35 m/s. Die Uhr läuft also
sechzigmal so schnell wie die Beine: vom Markt zur Mühle 31 Spielminuten, von der Schmiede in den Krug 44, von
Lindenbruch zum Markt 111, zur Mondlichtung 155. Tagespläne, Begrüßungen nach Uhrzeit und Zeitangaben in Texten
waren geschrieben, als kostete ein Ortswechsel keine Zeit.

**Befunde (vor der Korrektur)**

| Befund | Wo | Behoben durch |
|---|---|---|
| Figur kommt am Ziel nie an | Wendel (Mittag zu Hause: Weg 64 min, Pause 60 min), Thorwall (Lager zwischen Schmiede und Brücke) | Wendel isst auf einem Klotz vor der Mühle; Thorwall geht direkt zur Brücke |
| Aufenthalt von wenigen Minuten nach langem Weg | Brakka (8 min an der Koppel nach 82 min Weg), Thorgrim (16 min Mittagsbier), Milo (14 min am Lagertor) | Brakka räumt abends den Schmiedehof auf und geht dann in den Krug; Thorgrim bleibt mittags am Amboss; Milo geht direkt ans Feuer |
| Plan widerspricht dem eigenen Text | Mirella ging täglich fünf Stunden zur Mondlichtung und zurück („seit die Lichter tanzen, traut sich keiner mehr hin“) und war als Händlerin den halben Tag fort | arbeitet nachmittags im Kräutergarten |
| Zeitangabe in Tagebuch oder Hinweis stimmt nicht | Hilde „vormittags Markt“ (kam 11:02), Tibba „vormittags Markt“ (11:06), Pelaios „ab Mittag am Markt“ (14:02), Milo „nachmittags im Lager“ (24 Minuten) | früherer Aufbruch (Hilde am Stand 9:36–12:30, Tibba 9:51–15:00, Pelaios 12:17–15:30); Milos Hinweis nennt Lager und Brücke; 40 Aussagen stehen als Tabelle im Test |
| Zwei Figuren auf demselben Fleck | Rosa und Tilda am Gemüsestand (täglich 9–10 Uhr); auf Runden über den Markt teilten sich Aldric, Brakk, Rhogar und Till dieselben Punkte; Pip lief auf Tills Platz am Brunnen | Kundenplätze vor den Ständen; Runden weichen besetzten Punkten aus; Test für feste Plätze |
| Runde kommt nirgends an | alle Runden: das Ziel wechselte alle 20–50 s, auch mitten auf dem Weg – bei Rhogars Nachtstreife (Punkte 30–70 m auseinander) ständig | Pause zählt erst am Punkt |
| Text nennt einen Sitz, die Figur steht | Brakk „unter der Linde sitzt es sich besser“ (stand daneben), Till „Ich sitze hier am Brunnen“, Rosa und Pip über Vex: „sitzt an der Brücke“ | Brakk sitzt auf der Rundbank, Till auf der Bank am Markt; Vex „steht“ an der Brücke |
| Händlerin ohne Ware | Hilde stand am Westrand des Marktes, der Tuchstand war unbesetzt | Hilde steht hinter dem Tuchstand |
| Begrüßung setzt Ort oder Tätigkeit voraus, gewählt nach Uhrzeit | 48 Varianten bei 22 Figuren: Thorgrim („Feierabendbier … setz dich“ von 12 bis 13 Uhr, auch auf der Straße), Tilda, Wendel, Pip, Jasper, Brakka, Rosa, Aldric, Elinor, Vex, Hilde, Brakk, Till, Oswin, Alma, Marek, Gundula, Mirella, Ida, Rhogar | Bedingung `npcAt` je Aufenthaltsort; Regel R11 |
| Standardbegrüßung setzt den Arbeitsplatz voraus | Mirella („Willkommen in meiner Kräuterstube“ im Garten), Elinor („ins Haus des Morgenlichts“ auf dem Friedhof), Oswin („Herein, herein!“ im Krug), Hilde („Tritt ein“ auf dem Markt), Jasper („Am Wasser“ im Krug), Vex, Alma, Ruprecht, Brakka, Thorgrim, Wendel, Gundula, Marek, Milo („zum Ufer“ auf dem Markt), Yaevis (der Häher am Feuer) | Variante je Ort und eine neutrale für unterwegs; Regel R12 |
| Antwort unterstellt eine Stimmung, die nicht zu sehen ist | Berthold („Du siehst besorgt aus“ – er begrüßt gut gelaunt), Aldric und Ida („Du wirkst bedrückt“), Elinor („Du siehst sorgenvoll aus“), Tilda („Du hältst dir ständig den Rücken“) | Fragen, auf die die Figur erzählt; Regel R13 |
| Antwort setzt Wissen oder ein früheres Treffen voraus | Vex („diesmal will ich Antworten“ beim ersten Treffen; Silbermünzen; Tagebuch; „die Stadt auf keiner Karte“), Rosa (Met), Jasper (Idas Vater, Perlen, Räucherforellen, die Gelehrte), Pip (Ida; „Die Äpfel da im Eimer“; „ein Apfel für Hafer“), Rhogar (Westpass, Zeit im Heer), Ida (Karren; „wenn einem keiner hilft“), Till („Was hast du da in der Hand?“), Oswin (Maschine „da hinten“ im Krug) | umformuliert oder an „davon war die Rede“ gebunden |
| Handlung braucht eine Werkstatt, findet aber überall statt | Thorgrim schmiedete den Radbeschlag auch am Wirtshaustisch („Noch warm“), Rosa kochte auf dem Markt | nur am Amboss bzw. am Herd; sonst Auskunft, wohin man kommen soll |
| Abschied setzt eine Tätigkeit voraus | „Ich lass dich weiterarbeiten“ (Thorgrim im Krug), „Ich lasse dich weiterlesen“ (Vex unterwegs), „… bei deinen Schafen“ (Alma am Herd), „Halt den Rauch im Auge“ (Ruprechts Meiler ist kalt) | neutral; Regel R14 |
| Figur spricht für die Spielfigur | Tilda: „Und wie heißt du? {Name}? Das merk ich mir.“ | „Du musst {Name} sein – ein neuer Name bleibt hier keinen halben Tag geheim.“ |
| Zuruf passt nicht zum Ort | Alma („Hadmar! Nicht dorthin!“ am Herd), Hilde („Fass ruhig an“ auf der Landstraße), Jasper („Siehst du die Kreise auf dem Wasser?“ im Krug), Berthold („nur herein!“ zu Gästen im Schankraum), Oswin („Geschlossen!“ am Wirtshaustisch), Brakk, Thorwall, Pelaios, Milo, Allanon, Rosa, Tilda, Pip, Gundula | Filter `at`, `hour`, `walking`; 52 vorhandene Zurufe gebunden, 23 neue für Orte mit bisher nur einem Satz |
| Zuruf widerspricht dem Spielstand | Ruprecht warnt vor heißem Boden am kalten Meiler; Thorgrim „Feierabend“ ab 17 Uhr am Amboss; Elinor „Die Morgenandacht beginnt gleich“ bis 10 Uhr; Pelaios „Sechs schlafen“ ab 21:30, als noch vier am Feuer saßen; Till „darf nicht allein zum Brunnen“ | Bedingungen bzw. Wortlaut |
| Zuruf redet die Spielfigur auf etwas an, das sie nicht getan hat | Thorwall („Halt das ins Licht. Wo wurde es gefunden?“), Lionora („Zeig es mir noch einmal. Langsam.“) | ersetzt |
| Anrede in männlicher Form für jede Spielfigur | „Fremder“, „Landsmann“, „Soldat“, „Waldläufer“, „der Erste, der …“, „Ein Zwerg!“ – 33 Stellen in 12 Gesprächen und 3 Zurufen | zwei Formen `{…|…}` nach Körperbau |
| Volk und Klasse in männlicher Form bei weiblichen Figuren | „Hexenmeisterin · Gnom“ in Aufforderung, Namensschild und Tagebuch; Heldenbogen, HUD, Spielstände, Chronik der eigenen Figur | `raceLabel()`, weibliche Formen für Klassen und Hintergründe |
| Zwei Texte widersprechen einander | Aldric („ich schlafe wie ein Säugling“) gegen den Beginn der Hauptgeschichte; Chronik („über die Straße von Hohenstein“) gegen den Startpunkt auf der Weststraße und die verschüttete Straße; Thorwall „mittags bei Thorgrim“, der dann im Krug saß; Tilda („mittags kommt er zum Essen heim“) | angeglichen |
| Umweg durch fehlenden Wegpunkt | Stall → Koppel (12 m Luftlinie) 43 Spielminuten; Schmiedetür → Schmiedehof 27 | je ein Wegpunkt an der Hausecke: 27 und 15 Minuten |
| Tieferer Gesprächsknoten setzt einen Ort voraus | Aldric („Setz dich“ auf dem Markt und im Krug; „Die Chronik liegt hier im Rathaus“; zeigt unterwegs auf den Rand der Chronik), Milo (hält an der Brücke einen Bernstein „gegen das Feuer“, schiebt im Stehen Münzen „über sein Knie“), Alma (ruft in der Hütte den Leithammel heran), Pelaios („legt das Seil über die Knie“ auf dem Markt; „wenn das Seil hier liegt“; „arbeitet weiter“), Yaevis (Daumen „neben dem Feuer“ in den Boden; Halm „quer über dem Pfad“), Allanon („setzt sich“, „hört auf zu arbeiten“, „prüft den Docht der Laterne“) | 16 Stellen in 6 Gesprächen: Fassung für den Ort und eine für überall; die Chronik schlägt Aldric nur im Rathaus auf, sonst sagt er, wann man kommen soll; Regel R15 |
| Einblendung zum Auftrag abgeschnitten | Tagebucheintrag bis zum 217. Zeichen, höchstens drei Zeilen: Beim ersten Auftrag fehlte der Satz zu Tagebuch (J) und Karte (M) | ganze Sätze bis 250 Zeichen, Dauer nach Lesezeit; Test |
| Text auf Karten und Zeilen abgeschnitten | Klassenkarten („… und wer dir zu nahe komm…“); Volkskarten bei 1024×600 („Furchteinflößend · +1 K…“, „Drachengeboren…“); langer Name im HUD ohne Klasse; Begründung in der Handelszeile („… kauft so etw…“) | Umbruch statt Abschneiden; kleinere Embleme in schmalen Fenstern |
| Handel bei 960×540 nicht benutzbar | Detailfeld stand über den Listen und schob sie unter den Fensterrand; „Kaufen“ war nicht zu erreichen (Prozentwert für die Höhe in einer Rasterzeile mit Höhe „auto“) | dreispaltig bis 861 px Breite; Detailfeld in niedrigen Fenstern knapper; Begründung steht über dem Knopf |
| Heldenerstellung in niedrigen Fenstern | zwischen Kopf und Fuß blieben bei 960×540 rund 165 px (im Bild gemessen): das Namensfeld und eine angeschnittene Zeile Volkskarten | Kopf und Fuß knapper: 275 px – Namensfeld und zweieinhalb Zeilen |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1162 von 1162 in 61 Suites, davon 39 neu |
| Tagespläne aller Figuren gegen das Wegenetz (`tests/tagesplaene.test.ts`) | jeder Weg existiert; jede Figur kommt an und bleibt mindestens 20 Spielminuten; längster Weg am Stück 131 Minuten; keine zwei Figuren auf demselben Fleck; gesessen wird nur auf Sitzen; 40 Aussagen über Aufenthaltsorte stimmen |
| Begrüßung am Ort (Browser, 37 Fälle bei 20 Figuren, Zeitsprung an den Platz) | in jedem Fall die Begrüßung des Ortes: Thorgrim im Krug „Ein neues Gesicht am Tisch“, am Amboss „Hm. Du.“; Mirella im Garten „nicht in die Beete treten“, in der Stube „Willkommen zurück“; Elinor auf dem Friedhof „bei den Toten von Eichenfurt“; Hilde am Stand „Lindenbrucher Tuch!“, am Webstuhl „Tritt ein“; Brakka mit Pip am Tisch; Wendel auf dem Klotz, an der Mühle, im Krug; Alma auf der Runde über die Weide und am Herd |
| Ein ganzer Tag mit der echten Bewegungslogik, ohne Bild (`tests/tageslauf_sim.test.ts`; zwei Spieltage in Viertelsekunden, ausgewertet der zweite) | jede Figur steht an jedem Ort ihres Plans mindestens 20 Minuten; kleinster Abstand zweier stehender Figuren über den ganzen Tag 1,20 m (Thorgrim und Wendel an benachbarten Plätzen im Krug); alle sieben sitzen von 19:30 bis 21:30 Uhr durchgehend am Feuer; Thorwall und Milo gemeinsam an der Brückenfuge; Rhogars Nachtstreife und Aldrics Marktrunde erreichen je mindestens zwei Punkte; mit den Merkern der Geschichte: Yaevis am Mundloch von spätestens 0:45 bis 5:00, Allanon mindestens vier Stunden am Mundloch und abends am Feuer |
| Gegenprobe des Tests | mit Wendels altem Mittagsplan und Rosas altem Platz schlägt er an („steht dort höchstens 0 min“; „rosa / tilda: Abstand 0“) |
| Plätze im Bild (Browser) | Rosa steht vor dem roten Gemüsestand, Tilda dahinter; Brakk sitzt auf der Rundbank der Linde; Wendel sitzt mittags auf dem Klotz am Mühlweg; Till sitzt abends auf der Bank am Markt; Hilde steht um zehn am Platz hinter dem Tuchstand |
| Unterwegs angesprochen (Browser, die Figur geht wirklich, kein Zeitsprung an den Platz) | Thorgrim abends auf dem Weg zum Krug, Hilde morgens auf der Landstraße, Rosa auf dem Weg zum Markt: jeweils die neutrale Begrüßung ohne Ortsbezug (Hilde: „Hilde Garnweber, Weberin aus Lindenbruch. Vormittags stehe ich am Tuchstand …“) |
| Im Gehen angesprochen, nach der Korrektur (Browser, Version 2.24.0) | Hilde auf der Landstraße und Tibba auf dem Weg zum Markt bleiben stehen und wenden sich der Spielfigur zu; Gesicht im Bild |
| Bezeichnungen (Browser) | Schild bei Tibba „Hexenmeisterin · Gnomin“; Aufforderung „Mit Brakka sprechen – Schmiedelehrling · Orkin“, „Mit Lionora sprechen – Magierin · Hochelfe“ |
| Runden über den Markt (Browser, ab 12:36 Uhr) | Aldric, Brakk, Rhogar, Till, Tibba, Pelaios und Milo stehen an sieben verschiedenen Punkten; kleinster Abstand 7,3 m |
| Typografie aller Texte (4 135 Zeichenketten in Daten, Oberfläche und Regeln) | keine geraden Anführungszeichen oder Apostrophe, keine drei Punkte, keine doppelten Leerzeichen, keine Leerzeichen vor Satzzeichen, kein Bindestrich als Gedankenstrich, keine alte Rechtschreibung, keine offenen Anführungen; ein Treffer war eine zusammengesetzte Meldung und in Ordnung |
| Tiefere Gesprächsknoten (573 Texte, zu denen ein Weg ohne Ortsbedingung führt; 71 Regieanweisungen und Ortsangaben daraus gelesen) | 16 Stellen in 6 Gesprächen geändert; Regel R15 als Test, der an den alten Wortlauten anschlägt |
| Fenster der Oberfläche bei 1280×720, 1024×600 und 960×540 (Browser; automatische Suche nach abgeschnittenem, überlaufendem und überstehendem Text) | Heldenerstellung (alle Reiter), HUD, Inventar, Held, Tagebuch, Karte, Pause, Spielstände, Einstellungen, Steuerung und Handel bei allen drei Größen ohne Befund nach den Korrekturen; Gespräche (Ida, Elinor, Thorgrim, Aldric, Berthold) bei 1280×720 und 1024×600 |
| Volkskarten (Browser, drei Größen) | alle zehn Namen und Volksvorteile vollständig; der Tooltip jeder Karte bleibt im Fenster |
| Auswahl in der Heldenerstellung (Browser) | 275 px bei 960×540 (Namensfeld und zweieinhalb Zeilen Volkskarten, vorher eine angeschnittene Zeile), 335 px bei 1024×600, 401 px bei 1280×720 |
| Handel (Browser, 960×540 und 1024×600, alle 32 Einträge beider Listen angeklickt) | drei Spalten; „Kaufen“/„Verkaufen“ bei jedem Eintrag ganz im Bild (Langschwert mit Beschreibung und Wertezeile eingeschlossen); nimmt der Händler etwas nicht, stehen nur Grund und gesperrter Knopf da; Begründung in der Listenzeile zweizeilig statt abgeschnitten |
| Langer Name im HUD (Browser, 24 Zeichen) | bei 1024×600 eine Zeile, bei 960×540 zwei Zeilen, Klasse darunter; nichts abgeschnitten |
| Einblendung zum ersten abgeschlossenen Auftrag (Browser, Gespräch mit Berthold) | voller Text in drei Sätzen mit „Tagebuch (J)“ und „Karte (M)“; Textfeld bei 1280×720 und 1024×600 ohne Überlauf gemessen |
| Konsolenfehler in allen Durchläufen | keine |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32 Prüfungen bestanden |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 Prüfungen bestanden |
| Einzeldatei per `file://` | startet aus der Datei, meldet Version 2.24.0, keine Fehler in der Konsole |

**Nicht geprüft:** Runden über den Markt sind im Browser nur als Verteilung zu einem Zeitpunkt gesehen; dass die
Figuren von Punkt zu Punkt weitergehen und besetzten Punkten ausweichen, belegt der simulierte Tag, nicht eine
Beobachtung im Bild (das Spiel läuft in der Prüfumgebung weit unter Echtzeit). Die tieferen Gesprächsknoten sind mit
einer Stichwortsuche und anhand aller Regieanweisungen geprüft, nicht Satz für Satz gelesen – ein Ortsbezug ohne
eines der Stichwörter kann übersehen sein; inhaltliche Aussagen (wer was wann weiß) sind außerhalb der ersten
Gespräche nicht eigens geprüft. Von den 16 geänderten Stellen in tieferen Knoten ist Aldrics Chronik als Test
durchgespielt (Rathaus, Markt, Krug, unterwegs); die übrigen sind durch die Regel R15 und die bestehenden
Auftrags-Tests abgedeckt, im Browser aber nicht einzeln angespielt. Tagebuch- und Auftragstexte sowie
Beschriftungen in der Welt sind auf Typografie und auf Orts- und Zeitangaben geprüft, nicht neu gelesen. Gespräche
sind bei 960×540 nicht mit der automatischen Suche geprüft. Von der Einblendung zum ersten Auftrag sind Text und
Feldgröße gemessen; das Bild dazu entstand erst nach dem Ausblenden, und die Anzeigedauer ist nur als Rechenregel
getestet, nicht mit der Uhr. In den Einstellungen ist nur der obere Teil im Bild gesehen; die automatische Suche
erfasst die ganze Seite. Bezeichnungen für eine weibliche Spielfigur (Heldenbogen, HUD, Spielstände, Chronik) sind
durch Tests belegt; im Browser gesehen wurden weibliche Bewohnerinnen. Fenster kleiner als 960×540 sind ungeprüft.
Wie bisher: echte Grafikkarte, echter Controller, Firefox und Safari, Klang nach Gehör.

## Strenge Prüfung der Gespräche (Version 2.23.0, 12. November 2026)

Anlass: Beanstandung der Gespräche (verwirrend; Handlungen der Spielfigur im ersten Satz vorausgesetzt; Allanons Name
erst im Gespräch). Vorgehen: alle Gespräche der sieben Gefährten Knoten für Knoten gelesen, Ursachen benannt, als
Regeln gefasst, behoben und die Regeln als Tests über **alle** Gespräche festgeschrieben. Bild:
`docs/bilder/gespraeche_223.jpg`.

**Befunde (vor der Korrektur)**

| Befund | Wo | Behoben durch |
|---|---|---|
| Name erst im Gespräch; davor „Ansprechen · Mensch · Druide“ | alle Figuren vor dem ersten Gespräch | Aufforderung nennt immer den Namen, darunter Beruf und Volk |
| Text erzählt, was die Spielfigur tut („du das andere Ende“, „Halt kurz hier … Danke“) | Allanon (zweimal), Pelaios, Thorwall, Yaevis, Lionora | neu geschrieben; Regel R1/R3 |
| Figur behauptet, woher die Spielfigur kommt („über die Wiese“, „vom Markt“, „von der Brücke“) | Yaevis (dreimal), Tibba | neu geschrieben; Regel R3 |
| Figur antwortet auf eine Antwort, die nie gegeben wurde („Wer hält oben? … Ein Pflock. Gut.“) | Thorwall (viermal), Pelaios, Tibba (zweimal) | echte Fragen haben jetzt Antworten zur Auswahl, die übrigen sind umformuliert; Regel R2 |
| Falscher Name auf dem Schild: „MILO (…):“ unter „Thorwall“ | Rat am Feuer (6 Knoten), Wachen (2 Knoten mit je drei Sprechern) | ein Knoten je Sprecher mit `speaker`; Schild, Stimme, Lippen und Kamera folgen; Regel R5 |
| Szene läuft, obwohl Beteiligte fehlen | Platz am Feuer, Rat, Wachen: Bedingung war nur die Uhrzeit | Bedingung `withNpcs`; sonst Vertröstung; Regel R6 |
| „Alle sieben am Feuer“ gab es nie: Pelaios kam um 22:29 an und musste um 22:15 wieder gehen, Tibba 20:29, Allanon 19:53 | Tagespläne ohne Wegzeiten (bis 2,5 Spielstunden) | Pläne verschoben; alle sitzen 19:08–21:30; `tests/feuerrunde.test.ts` rechnet gegen das Wegenetz |
| Yaevis’ Nachtwache erreichte das Mundloch erst gegen Mitternacht und brach dann ab (in 2.22 nur per Zeitsprung geprüft) | Tagesplan | zusätzlicher Eintrag ab Mitternacht; Wache von etwa 23:50 bis 5:00 |
| Begrüßung passt nicht zum Ort („Morgenlicht hat hier das Hausrecht“ unterwegs, Linden-Ast am Mundloch) | Begrüßungen nach Uhrzeit bei allen sieben | Bedingung `npcAt`; Regel R7 |
| Am Feuer „sitzen“ alle laut Text, standen aber | Lager | sieben Sitzklötze, Tätigkeit „sitzen“; wer angesprochen wird oder spricht, dreht sich im Sitzen zu |
| Stimmungsanzeige falsch („betrübt“ bei „allein“, „aufgebracht“ bei „schweigen“) | Schätzung aus dem Text | bei den Gefährten nur noch festgelegte Stimmungen; zwei Stichwörter entfernt |
| Antwort setzt Wissen voraus | Tibba, Lionora, Thorwall (Auftrag in der Themenliste, bevor davon die Rede war); 13 Antworten älterer Gespräche nennen Unbekannte; Oswin „Du wirkst heute so still“ beim ersten Besuch | Aufträge beginnen im passenden Knoten; Bedingung „Person bekannt“; Oswin umformuliert; Regel R10 |
| Rede und Regieanweisung nicht zu unterscheiden | alle Gespräche | Regieanweisungen kursiv und gedämpft |
| Lange Texte ragten unbemerkt aus dem Feld | 1 Text über 560 Zeichen | gekürzt; Feld fasst sechs Zeilen; Regel R8 |

**Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1123 von 1123 in 57 Suites, davon 15 neu: zehn Gesprächsregeln (R1–R10) über alle Gespräche, Orts- und Anwesenheitsbedingung, Abend am Feuer, Nachtwache, Allanon am Mundloch und Brückenszene gegen die wirklichen Wegzeiten |
| Name vor dem Gespräch (Browser, frisch gestartetes Spiel) | Aufforderung bei Allanon am Startpunkt: „Mit Allanon sprechen – Druide · Mensch“ |
| Erste Begegnung mit allen sieben (Browser) | jede Figur nennt ihren Namen; vier bis sechs Antworten; Regieanweisungen kursiv; Allanon am Startpunkt mit dem Ast, den er selbst von der Straße zieht |
| Begrüßung nach Ort (Browser) | Thorwall 8:10 im Tempel: Gebet und Morgenlicht; Allanon 12:00 an der Linde: der Ast; an anderen Orten die neutrale Begrüßung |
| Szene nur mit allen sieben (Browser) | mittags in der Schmiede: Vertröstung, Auftrag bleibt offen; 20:00 Uhr, alle sechs im Umkreis von 3–6 m sitzend: Platz am Feuer und Rat beginnen |
| Sprecherwechsel im Rat (Browser) | Schild der Reihe nach Thorwall, Milo, Pelaios, Tibba, Allanon, Yaevis, Lionora, Thorwall; Kamera zeigt jeweils die sprechende Figur halbnah; Stimmungen wie festgelegt |
| Wachen-Szene (Browser, mit der Kamera vor der Annäherung) | acht Schritte, Schild wechselt je Sprecher, Zusage gesetzt |
| Sitzen und Zuwenden (Browser) | alle sieben sitzen auf den Klötzen; Thorwall und Yaevis von hinten angesprochen: drehen sich zur Spielfigur, nach dem Gespräch zurück zum Feuer |
| Konsolenfehler in allen Durchläufen | keine |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32 Prüfungen bestanden |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 Prüfungen bestanden |
| Einzeldatei per `file://` | startet aus der Datei, meldet Version 2.23.0, keine Fehler in der Konsole |

**Nicht geprüft:** Der Abend am Feuer ist im Browser nur nach einem Zeitsprung betrachtet (der setzt alle Figuren
an ihren Platz); dass sie den Platz zu Fuß rechtzeitig erreichen, belegt der Test gegen das Wegenetz, nicht eine
Beobachtung in Echtzeit – ebenso Yaevis’ Ankunft am Mundloch. Die Wachen-Szene wurde mit der näheren Kamera nicht
erneut aufgenommen (gleiche Technik wie im Rat). Die älteren Gespräche (Aldric, Berthold, Ida und andere) sind
durch die zehn Regeln geprüft, aber nicht Satz für Satz neu gelesen; ihre „? …“-Stellen sind Echos auf die eben
gewählte Antwort und deshalb von Regel R2 ausgenommen. Die neuen Wortlaute sind mit einem Volk und einer Klasse
gespielt. Ob jede Regieanweisung zur tatsächlichen Pose der Figur passt (etwa „schießt ein Seil auf“), lässt sich
nicht automatisch prüfen; die Figuren haben dafür keine eigenen Animationen.

## Was der Rat beschloss (Version 2.22.0, 12. November 2026)

Umfang: drei Folgeaufträge aus dem Rat am Feuer (`q_shaft`, `q_tracks`, `q_year`), der Wetterschacht als zweiter
Zugang zum Silberstollen, der fünfte Ausgang der Hauptgeschichte („Wache der Sieben“), Tagespläne mit Bedingungen.
Bild: `docs/bilder/was_der_rat_beschloss.jpg`.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1108 von 1108 in 55 Suites, davon 12 neu: alle drei Folgeaufträge und der fünfte Weg über die echten Dialoge und Welt-Aktionen (von Milos Angebot bis zum Bericht bei Aldric und zum Schluss in der Chronik), Kletterübergang, bedingte Tagespläne |
| „Wo die Luft zieht“ im Browser (Waldläufer) | ohne Auftrag ist die Stelle nicht wählbar; Beginn bei Milo; Schacht über „[Naturkunde]“ gefunden; ohne Seil kein Abstieg wählbar; Knotenseil von Pelaios (1 im Rucksack); am Pflock festgemacht (Seil verbraucht); Abschluss bei Milo mit Bernstein |
| Wetterschacht als Zugang | „Am Knotenseil in den Stollen hinabsteigen“ führt in die Vorkammer, „Am Knotenseil hinaufklettern“ zurück an den Hang; von der Vorkammer aus ist die Mauer zur Schatzkammer wählbar, ohne dass der Felsbrocken bewegt wurde |
| „Wer vor uns da war“ im Browser | Beginn bei Yaevis, alle drei Spuren gelesen, Bericht, Gespräch mit Aldric (im Dorf angetroffen), Abschluss bei Yaevis |
| „Das Jahr dazwischen“ im Browser | Beginn bei Lionora; Kerben in der Vorkammer gezählt; Thorwall liest die Runen (in der Schmiede angetroffen); Ratsbuch im Archiv mit der Lesetaste gelesen, Flag gesetzt; Tibba erst nach den Kerben; Abschluss bei Lionora (300 EP, Lindenblütensud) |
| Wache der Sieben im Browser | vor dem Fund des Sternenherzens bietet Thorwall nur „Was fehlt noch“ an; danach abends am Feuer die Szene in vier Schritten, `thorwall.vigil_ready` und `main.ready` gesetzt, Hauptgeschichte auf Stufe „rest“; Allanons Zeile; am Sternenherz Weg „[Wache …]“ gewählt, Stufe „report“; Bericht bei Aldric, Auftrag abgeschlossen mit Ausgang `vigil`; Chronik zeigt den neuen Schluss und die drei neuen Einträge |
| Tagespläne mit Bedingung im Browser | Yaevis 22:00: ohne Auftrag auf der Schlafrolle, nach „Wer vor uns da war“ am Pfad zum Mundloch, um 1:00 wieder im Lager, um 20:00 am Feuer; Aufbruch in Echtzeit beobachtet (21:24 am Feuer, 21:36 unterwegs). Allanon 10:00: ohne Abmachung auf der Weststraße, nach der Abmachung am Mundloch, abends am Feuer, nach der Wache wieder auf der Weststraße |
| Konsolenfehler in allen Durchläufen | keine |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32 Prüfungen bestanden |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 Prüfungen bestanden |
| Einzeldatei per `file://` | startet aus der Datei, meldet Version 2.22.0, keine Fehler in der Konsole |

Unterwegs gefunden und behoben: Die Lichtsäule im Schacht war zuerst ein Zylinder mit falsch liegender Textur
(heller Ring am Boden) – jetzt drei gekreuzte Flächen mit weichem Verlauf. Für die Spuren am Mundloch gab es nur
Pfotenabdrücke; es gibt jetzt eigene Modelle für Füße und Stiefel. Lionoras Antwort passte nicht in das Textfeld
und ist auf zwei Schritte verteilt.

**Nicht geprüft:** der Fund des Schachts mit Fackel und mit Spürsinn (gespielt: Naturkunde; die beiden anderen Wege
sind per Test gesichert), der fünfte Weg zusammen mit anderen vorbereiteten Wegen am Sternenherz (Auswahl dort ist
unverändert und für die übrigen Wege früher geprüft), andere Völker und Klassen in den neuen Gesprächen, Yaevis’
ganzer Fußweg bis zum Mundloch (beobachtet wurde der Aufbruch; das Ziel wurde über einen Zeitsprung geprüft), die
neuen Zurufe. Der Stand „Hauptgeschichte auf Stufe prepare“ wurde für die Wache im Spielstand gesetzt, nicht
erspielt. Bei einem Gespräch stand die Spielfigur nach einem Sprung der Prüfung auf einer Kiste; die Kamera zeigte
dann den Hinterkopf statt des Gegenübers – im normalen Spiel nicht nachgestellt.

Fußspuren am Mundloch, von oben betrachtet: Stiefelabdrücke mit Absatz und Stocklöchern auf dem Pfad, drei Reihen
kleiner nackter Füße mit Zehen vor dem Tor, eine Reihe mit kurzem Schritt an der Halde – alle drei gut zu erkennen.
Dabei gefunden und behoben: Die Abdrücke lagen zuerst unter dem Wegband (Wege liegen als eigene Fläche 3,5 cm über
dem Gelände), waren am Hang zur Hälfte versenkt und fielen zu klein aus. Sie liegen jetzt 7 cm über dem Gelände und
folgen einzeln der Neigung des Bodens; der Stiefel besteht aus vier kleinen Stücken.

## Rat am Feuer und Nachprüfung zu 2.20 (Version 2.21.0, 12. November 2026)

Umfang: neuer Auftrag „Rat am Feuer“ (Szene mit allen sieben, führt auf die Hauptgeschichte zu) und die vollständige
Nachprüfung dessen, was im Bericht zu 2.20 als ungeprüft stand. Bild: `docs/bilder/rat_am_feuer.jpg`.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1096 von 1096 in 54 Suites, davon 2 neu |
| Rat am Feuer im Browser | Beginn bei Lionora („Wo könnte der zweite Stern sein?“); ohne Platz am Feuer bleibt der Auftrag auf der Stufe „Platz“ und Thorwall bietet die Szene nicht an; mit Platz abends (19:40) die ganze Szene in acht Schritten: Thorwall, Milo, Pelaios, Tibba, Allanon, Yaevis (mit dem Satz über Fyra, weil ihre Questlinie abgeschlossen war), Lionora, Abmachung. Abschluss mit den Gaben: Rauchkugel, Funkenpulver, zwei Lindenblütensud, zwei Heiltränke, Fackeln, Seil |
| **Nachprüfung 2.20:** anderes Volk, andere Klasse | Durchlauf als Zwerg und Kämpfer: erste Begegnung mit Allanon, „Sieben am Feuer“ begonnen, drei Questlinien abgeschlossen, 13 Ratschläge – ohne Fehler |
| Nachprüfung: Thorwalls Fuge mit Steinkunde | als Zwerg ohne Milos Hinweis geöffnet (Milos Tipp nicht gesetzt), Keil erhalten, Auftrag abgeschlossen |
| Nachprüfung: Fürsprache beim Schmied | Handelsfenster bei Thorgrim zeigt „Preise: Thorwalls Fürsprache“ |
| Nachprüfung: Milos Ende „ausgelegt“ | Steinsalz bei Brakk gekauft (8 Gold), bei Milo ausgelegt: Gold 87 → 122 (35 wie vorgesehen), Salz verbraucht |
| Nachprüfung: Brakks Nachlass | Handelsfenster bei Brakk zeigt „Preise: Milos Handel“ |
| Nachprüfung: Lionoras Auftrag mit wirklich gelesenen Texten | Chronik im Rathaus und Steintafel an der Alten Warte per Taste gelesen, beide Flags gesetzt, Stufe wechselt, Abschluss |
| Nachprüfung: 13 Ratschläge zu fremden Aufträgen | alle 13 erscheinen bei laufendem Auftrag und führen zu ihrem Text (Aufträge dafür im Spielstand aktiv gesetzt) |
| Nachprüfung: Rauchkugeln von Pelaios | Rucksack 0 → 2, danach wird die Frage nicht mehr angeboten |
| Nachprüfung: Schlinge über Naturkunde | Weg „[Naturkunde]“ gewählt, Fyra befreit, Auftrag abgeschlossen |
| Nachprüfung: Fyra im Lager | im laufenden Spiel abgefragt: vor dem Auftrag sichtbar, während der Suche ausgeblendet (auch als Hindernis), nach der Befreiung wieder sichtbar |
| Nachprüfung: Weg zur Brücke in Echtzeit | ab 15:15 gehen Thorwall (vom Vorratsplatz) und Milo (vom Lagereingang) nach Norden los; beobachtet über sechs Spielminuten |
| Nachprüfung: Kamera nach langem Lauf | nach rund 25 Gesprächen in fünf Innenräumen: Sichtfeld unverändert (62°), Abstand wieder 4,8 m, Bild im Lager normal |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32 Prüfungen bestanden |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 Prüfungen bestanden |
| Einzeldatei per `file://` | startet aus der Datei, meldet Version 2.21.0, keine Fehler in der Konsole |

**Nicht geprüft:** Thorwalls Vertröstung des Rats am Tag (der Knoten ist per Test gesichert; im Durchlauf war die
Option beim Öffnen des Gesprächs noch nicht da, weil der Platz am Feuer erst im Spielstand gesetzt wurde), die
Beiträge von Milo, Tibba und Allanon in der Fassung nach abgeschlossener Questlinie (gespielt wurde die
Grundfassung; die Fassung von Yaevis wurde gespielt), der Weg von Thorwall und Milo bis zur Ankunft an der Brücke
(beobachtet wurde der Aufbruch), der Rat mit anderen Völkern und Klassen. Fyras Rückkehr ist über den Spielzustand
geprüft, im Bild war sie beim Aufnahmezeitpunkt nicht im Ausschnitt.

## Die Gefährten im Mittelpunkt (Version 2.20.0, 12. November 2026)

Umfang: sieben Questlinien (je eine pro Figur), Allanon als erste Begegnung am Startpunkt, 13 Ratschläge zu Aufträgen
anderer Auftraggeber, gemeinsame Szene an der Brücke, Fyra verschwindet und kehrt zurück, zwei Kamerafehler behoben.
Bild: `docs/bilder/gefaehrten_quests.jpg`.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1094 von 1094 in 54 Suites, davon 31 neu |
| Spielstart im Bild | Allanon steht wenige Schritte vor dem Startpunkt auf der Weststraße, der Ast liegt am Wegrand; erstes Gespräch beginnt mit „fass mal mit an“ |
| „Sieben am Feuer“ bei Allanon begonnen | Auftrag aktiv, Stufe „kennenlernen“ |
| Alle sieben Questlinien in einem Durchlauf im Browser von Anfang bis Ende gespielt | siehe die folgenden Zeilen; jede Option war vorhanden, jede Stufe wechselte wie vorgesehen |
| Was ich übersehe (Allanon) | Annahme, Beobachtung am Wolfspfad (sechs Sekunden stehen bleiben), Bericht: abgeschlossen, drei Krüge Lindenblütensud |
| Die dritte Fuge (Thorwall) | ohne Milos Griff bleibt die Fuge zu; nach Milos Hinweis öffnet sie sich, Keil im Rucksack; Thorwall nimmt ihn, Fürsprache beim Schmied gesetzt |
| Der zweite Vorschlag (Milo) | Hilde und Brakk gefragt, zurück zu Milo: „Salz auslegen“ fehlt ohne Steinsalz, Ende „Weidezaun“ gewählt, drei Salzbrezeln |
| Quitt (Pelaios) | drei Heringe nachgeschlagen, Seil bei Brakk gekauft (4 Gold), Abschluss: Gold 106 → 118 (genau zwölf), eine Rauchkugel |
| Selbst gesehen (Tibba) | Besuch der Alten Warte schaltet den Bericht frei, Kreide erhalten, Zeichen am Aufgang gezogen (Kreide verbraucht), Abschluss mit zwei Funkenpulvern |
| Fyras Spur (Yaevis) | Füchsin im Lager vor dem Auftrag zu sehen, nach Annahme fort; zwei Spuren am Ufer, Schlinge am Südforst mit den Wegen „Naturkunde“ und „Erst hinsetzen“, Abschluss mit dem Eschenfuchs |
| Die ungestellte Frage (Lionora) | Annahme, beide Lese-Flags im Spielstand gesetzt (nicht gelesen), Abschluss |
| Begegnung an der Brücke (15:40) | Thorwall und Milo stehen an ihren Plätzen an der Fuge |
| Kamera nach Gesprächen | Ursache der „Kamera im Nacken“ in langen Prüfläufen gefunden (Sichtfeld wurde bei niedriger Bildrate nicht zurückgestellt) und mit Test abgesichert; Abstand und Sichtfeld über einen Lauf mit zwölf Gesprächen und fünf Weltaktionen protokolliert |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.20.0, ohne Konsolenfehler |

**Nicht geprüft:** die zweiten Wege und Enden (Thorwalls Fuge mit Steinkunde, Milos Ende „ausgelegt“, die Schlinge
über Naturkunde), Lionoras Auftrag mit tatsächlich gelesenen Texten (die Flags wurden gesetzt), die 13 Ratschläge
zu fremden Aufträgen im Spiel (sie erscheinen nur bei laufendem Auftrag; durch Inhaltsregeln und Tests geprüft, nicht
gespielt), die Rauchkugeln von Pelaios, die Fürsprache beim Schmied und Brakks Nachlass als Preis im Handelsfenster,
die Rückkehr der Füchsin im Bild, die Wege von Thorwall und Milo zur Brücke in Echtzeit, alle Questlinien mit
anderen Völkern und Klassen als Mensch/Waldläufer. Die behobene Kamera wurde nach der Korrektur nicht noch einmal
in einem langen Lauf im Bild geprüft (nur über den neuen Test und die Standardprüfungen).

## Die sieben Gefährten (Version 2.19.0, 12. November 2026)

Umfang: sieben vorgegebene Figuren (Name, Volk, Klasse, Geschlecht aus den Dateinamen der Porträts; Aussehen nach
den Bildern) mit Lager, Tagesläufen, Gesprächen, Zurufen und dem Auftrag „Sieben am Feuer“; Fuchs, Zelt und
Schlafrolle als neue Modelle; Charakterführung nach dem Spielleitfaden (`docs/GEFAEHRTEN.md`); Gesprächskamera für
kleine Figuren, enge Stellen und Umstehende. Bilder: `docs/bilder/gefaehrten.jpg`, `docs/bilder/gefaehrten_feuer.jpg`.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 1063 von 1063 in 53 Suites, davon 80 neu (darunter je ein Test für die erste Reaktion jeder der sieben Figuren und einer für Fyra, Sylthari, Tibbas Geheimnis, Milos Geschenk und Pelaios’ Grenze) |
| Vorgaben | Test hält Name, Volk, Klasse (Titel) und Geschlecht jeder der sieben Figuren fest, dazu die Merkmale aus den Porträts (Frisur, Farben, Hörner, Bart, Kopfschmuck, Waffe) |
| Sieben Nahaufnahmen im Gespräch bei Tageslicht (Stufe „Hoch“) | jede Figur an ihren Merkmalen zu erkennen: Yaevis mit Goldreif und braunem Haar, Tibba mit silberviolettem Haar und violetten Augen, Thorwall mit rotem Zopfbart und Kettenpanzer, Pelaios mit Hörnern, dunkelblauer Haut und glühenden Augen, Milo mit schwarzem Wuschelkopf und grünen Augen, Lionora mit blauer Haut, hellem Haar und Silberreif, Allanon mit dunklen Locken und grünem Umhang |
| Lager im Bild: Tag, Abend, Nacht | Zelte, Feuer mit Rauch, Schlafrollen, Fuchs läuft umher; abends stehen sechs am Feuer (Pelaios sitzt im Krug), nachts liegen sechs auf ihren Schlafrollen („schläft tief und fest“), Pelaios wacht am Ausguck |
| Tagesläufe (Uhr gestellt, acht Zeitpunkte) | alle sieben an den vorgesehenen Orten: Tempel, Schmiede, Dämmerwald, Markt, Friedhof, vor und im Krug, Linde von Lindenbruch, Uferwiesen, Lager |
| Keine Doppelbelegung | Test prüft im Viertelstundentakt, dass nie zwei der sieben auf demselben Wegpunkt stehen |
| Auftrag „Sieben am Feuer“ im Browser von Anfang bis Ende | Annahme bei Thorwall mittags in der Schmiede; nach Gesprächen mit Tibba, Pelaios, Milo, Lionora, Allanon und Yaevis wechselt der Auftrag auf „Platz am Feuer“; mittags verweist Thorwall auf den Abend („zugesagt ist der Platz am Feuer, also bekommst du ihn am Feuer“), um 19:30 am Feuer schließt er ab: 200 EP, Münze im Rucksack; angelegt Leben 32 → 34 und Ausdauer 100 → 112 (aus dem ersten Durchlauf) |
| Charakterführung nach `docs/GEFAEHRTEN.md`, im Browser durchgespielt | jede erste Reaktion erscheint beim ersten Ansprechen (Thorwall fragt, wer zuständig ist; Tibba fängt den Satz neu an; Pelaios schießt ein Seil auf und nennt seine Bedingungen; Milo zählt die Wege hinaus; Lionora stellt ihre Frage; Allanon lässt mit anfassen; Yaevis liest die Halme). Alle Themen und Vertiefungen aufgerufen (33 Schritte, keiner fehlte) |
| Besondere Momente | Milo verschenkt die Glasperle genau einmal (Rucksack 0 → 1, Option danach fort); Pelaios’ Option zum Jungen im Stollen erscheint nur bei laufendem Auftrag „Verschollen im Stollen“ (Auftrag dafür im Spielstand gesetzt); Tibbas Vertrauensfrage fehlt vor dem Platz am Feuer und erscheint danach, anschließend ist die Pausen-Frage erledigt; Thorwall vertröstet mittags und hält abends Wort; Lionoras Begrüßung beim Mondaufgang (19:30) |
| Gesprächskamera, kleines Gegenüber | Tibba, Thorwall und Alma: Gesicht frei, vorher lag die Schulter der Spielfigur davor (Vergleichsbilder) |
| Gesprächskamera, Umstehende | drei Tests: kleines Gegenüber (Kamera weiter seitlich und tiefer), Figur am Kameraort (andere Einstellung wird gewählt), Figur in der Sichtlinie (Sicht führt daran vorbei); am Feuer im Bild (19:40, sechs Figuren im Kreis): Thorwall und Tibba je von außen und von innen angesprochen, Milo und Lionora von außen – in allen sechs Bildern ist das Gesicht frei, vorher steckte die Kamera bei zwei von drei Versuchen in einer Nachbarfigur |
| Gesprächskamera, Hindernis im Rücken | Milo (Feuer), Lionora (Holzstoß), Allanon (Linde): Ansicht von der Seite statt Großaufnahme eines halben Gesichts (Vergleichsbilder) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.19.0, ohne Konsolenfehler |

**Nicht geprüft:** die Wege der sieben zwischen ihren Stationen in Echtzeit (geprüft sind die Stationen über die
gestellte Uhr und die Erreichbarkeit der Wegpunkte), nicht alle Begrüßungen nach Tageszeit und nach abgeschlossenem
Auftrag, Thorwalls Gespräch über das Silbererz und Tibbas Befragung nach der Gruft (beide brauchen Fortschritt in
anderen Aufträgen; durch die Inhaltsregeln geprüft, nicht gespielt), Allanons Wolfs-Warnung bei laufendem Auftrag
„Heulen am Waldrand“ (gespielt wurde die Korrektur nach besänftigten Wölfen), das Lager bei Regen und
auf den Stufen „Mittel“ und „Niedrig“ im Bild, die neue Seitenansicht der Gesprächskamera in Innenräumen, die
Bildrate mit sieben Figuren am Feuer auf echter Grafikkarte. Die Halstätowierung und die Ohrringe aus Tibbas
Porträt sowie die Narben aus Milos Porträt kann das Figurensystem nicht darstellen; Tibbas Zeichen ist deshalb
„unter dem Kragen“ (Gespräch).

## Weiler Lindenbruch und der Hausierer (Version 2.18.0, 12. November 2026)

Umfang: neuer Ort an der Weststraße mit zwei begehbaren Häusern, drei Bewohner mit Tageslauf (Hilde, Alma, Brakk),
Auftrag „Wolle für den Winter“, siebter Händler, neue Modelle (Dorflinde, Webstuhl, Viehglocke) und ein neues
Gegenstandsbild. Bild: `docs/bilder/lindenbruch.jpg`.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 983 von 983 in 51 Suites, davon 30 neu (Inhaltsregeln für drei Gespräche und einen Auftrag, Ort, Tagesläufe, Händler) |
| Ort im Bild (Stufe „Hoch“): Abzweig mit Wegweiser, Hof mit Linde und Brunnen, Weberei, Schäferhütte, Weide, Schlehenhag, Abend mit erleuchteten Fenstern | Häuser stehen frei, Tiere im Hof und auf der Weide, Ortsname im HUD und auf der Übersichtskarte |
| Auftrag „Wolle für den Winter“ im Browser von Anfang bis Ende | Annahme bei Hilde, Glocke am Schlehenhag aufgenommen (Stufe „alma“), Alma gibt drei Vliese (Stufe „weave“), Hilde schließt ab: Gold 70 → 90, 150 EP, Umhang im Rucksack |
| Umhang anlegen | „Lindenbrucher Wollumhang ausgerüstet“, Leben 32 → 34, moosgrün an der Figur |
| Tagesläufe (Uhr gestellt) | Hilde: 7 Uhr Webstuhl, 10:30 Markt, 14 Uhr Webstuhl, 20 Uhr Tisch, 23 Uhr Bett. Alma: Weide, 12:20 Hof, abends Hütte. Brakk: 6:36 Krug, 8 Uhr Linde, 11 Uhr Markt, 15 Uhr Wegkreuz, 19 Uhr Krug, nachts im Krug unter dem Dach |
| Wege in Echtzeit | Hilde verlässt um 9:30 das Haus durch die Tür und geht Richtung Straße; Alma steht um 5:30 auf und geht zur Tür |
| Brakk im Gespräch | drei Gerüchte passend zum Spielstand (Webstuhl, Köhler, Zollhaus), Handel öffnet „Brakks Kiepe“, Kauf einer Salzbrezel für 5 Gold |
| Innenräume | Weberei mit Webstuhl, Spinnrad, Musterbuch (lesbar); Schäferhütte; Türen frei (Kollisionstest) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.18.0, ohne Konsolenfehler |

**Nicht geprüft:** Hildes ganzer Weg bis zum Markt und zurück in Echtzeit (beobachtet wurden die ersten Minuten;
Ankunft und Rückkehr nur über die gestellte Uhr), Brakks Wege zwischen seinen Stationen in Echtzeit, die zweite
und dritte Fassung seiner Gerüchte (nach begonnenen oder gelösten Aufträgen – durch Tests auf Bedingungen
abgedeckt, nicht gespielt), Almas Wandern zwischen allen drei Weidepunkten, der Ort bei Regen und auf den Stufen
„Mittel“ und „Niedrig“ im Bild, der Auftrag mit anderen Völkern und Klassen als Mensch/Waldläufer.

## Abnahmefassung (Version 2.17.0, 11. November 2026)

Umfang: Auswahl mit Pfeiltasten und Steuerkreuz in Inventar und Handel; Abnahmeblatt `docs/ABNAHME.md`; Test für
das Löschen der Tagesflags.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 953 von 953 in 51 Suites, davon 2 neu |
| Inventar im Browser: Pfeil rechts, Pfeil links, Eingabe | Auswahl wandert von Brot zu Heiltrank und zurück, Eingabe isst das Brot (Leben 27 → 29, Stapel 2 → 1) |
| Handel bei Oswin im Browser: Pfeil ab, rechts, links, ab, Eingabe | Auswahl wandert durch das Angebot, wechselt zum Rucksack und zurück, Eingabe kauft (Gold 70 → 64) |
| Tageswechsel | löscht `daily.*`, lässt andere Flags stehen (Test) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.17.0, ohne Konsolenfehler |

**Nicht geprüft:** die Auswahl im Inventar über mehrere Zeilen (Pfeil auf/ab), mit gesetztem Filter und mit dem
vorgetäuschten Controller statt der Tastatur (das Steuerkreuz sendet dieselben Tasten); der Tageswechsel im
laufenden Spiel. Die offenen Punkte der Abnahme stehen in `docs/ABNAHME.md`.

## Controller und „Antwort aus dem Archiv“ (Version 2.16.0, 11. November 2026)

Umfang: Controller-Unterstützung (Gamepad → Tastendrücke, rechter Stick → Kamera), Hilfetext; Auftrag „Antwort
aus dem Archiv“ mit neuen Gesprächsstellen bei Marek, Gundula und Ilvara.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 951 von 951 in 51 Suites, davon 5 neu (Stick, Knöpfe, Kamerastick, Tastenzeichen; Auftrag) |
| Controller im Browser mit vorgetäuschtem Gamepad: linker Stick, rechter Stick, Start, B, A, Steuerkreuz | Figur läuft, Kamera dreht (Laufrichtung ändert sich), Start öffnet und B schließt das Menü, A spricht einen Bewohner an, Steuerkreuz und A wählen eine Antwort im Gespräch; ohne Konsolenfehler |
| „Antwort aus dem Archiv“ im Browser | vor „Salz für das Tal“ nicht angeboten; Brief von Marek, Vorlesen bei Gundula, Nachricht an Ilvara, Abschluss; Brief abgegeben |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.16.0, ohne Konsolenfehler |

**Nicht geprüft:** ein echter Controller – geprüft wurde nur mit einem vorgetäuschten Gamepad in Chromium; andere
Fabrikate, Belegungen ohne „standard“, Trigger als Achsen und das Gefühl der Kamerageschwindigkeit sind offen.
Springen, Rennen, Schleichen, Heiltrank, Karte, Tagebuch und Inventar per Controller wurden nicht einzeln
ausgelöst (sie laufen über dieselbe Zuordnung wie die geprüften Knöpfe). Fenster wie Inventar oder Handel lassen
sich mit dem Controller öffnen und schließen, aber noch nicht vollständig darin bedienen (Auswahl von
Gegenständen braucht die Maus).

## Gegenstandsbilder und „Salz für das Tal“ (Version 2.15.0, 11. November 2026)

Umfang: gemeinsamer Filter für alle Gegenstandssymbole (Tintenrand, Schatten); Auftrag „Salz für das Tal“ mit drei
neuen Gesprächsstellen bei Thorgrim, Mirella und Elinor und einem Preisnachlass bei Marek.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 945 von 945 in 50 Suites, davon 1 neu |
| Symbole im Inventar (zwölf Gegenstände, alte und neue) | Rand und Schatten bei allen, nichts abgeschnitten; `docs/bilder/gegenstandsbilder.jpg` |
| „Salz für das Tal“ im Browser: Annahme bei Marek, Bestellungen bei Thorgrim, Mirella und Elinor, Abschluss | Stufen ask → report, Abschluss mit Belohnung |
| Fuhrmannspreis | Steinsalz kostet danach 6 statt 7 Gold |
| „Den Kreis halten“ vor dem Vertrag | nicht vorhanden |
| „Den Kreis halten“ nach dem Vertrag, einmal ausgeführt | danach für diesen Tag nicht mehr anwählbar |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.15.0, ohne Konsolenfehler |

**Nicht geprüft:** „Den Kreis halten“ am Folgetag – im Test ließ sich der Tageswechsel nicht innerhalb der Wartezeit
herbeiführen; das Zurücksetzen der Tages-Flags ist dasselbe wie beim Angeln und dort durch Tests abgedeckt. Die
Symbole in Handel, Heldenbogen und Truhen sowie in kleiner Größe (Fähigkeitenleiste) im Bild; die Kosten des
Filters bei sehr vielen Symbolen.

## Nachprüfung und sichtbare Folgen (Version 2.14.0, 11. November 2026)

Umfang: Salzwagen als Weltobjekt, das mit dem Spielstand erscheint; „Den Kreis halten“ erst nach dem Vertrag
sichtbar; Nachprüfung der Punkte, die in 2.10 bis 2.13 unter „Nicht geprüft“ standen.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 943 von 943 in 50 Suites, davon 1 neu |
| Salzwagen: vor dem Vertrag | Stelle leer, nichts anwählbar |
| Salzwagen: nach dem Vertrag | steht am Zollhaus, anwählbar („Den Salzwagen ansehen“); `docs/bilder/salzwagen.jpg` |
| „Die schweigenden Steine“, zweites Ende (Abreibung zu Ruprecht) | Abschluss „oath“ mit Belohnung |
| „Was Hadmar versprach“, erstes Ende (Vertrag wie er war) | Abschluss „renewed“, 60 Gold erhalten |
| Kauf bei Marek (Rauchwurst, Steinsalz, Brezel), Verkauf (Brot) | gekauft für 11, 7 und 5 Gold, Brot für 1 Gold verkauft – nur bei geöffnetem Handelsfenster, wie bei den anderen Händlern |
| Wirkung der neuen Waren | +6 Leben; +30 Ausdauer; +3 Leben und +15 Ausdauer |
| Kerbholz in der Köhlerhütte | anwählbar und lesbar |
| Abend (21 Uhr) und Nacht (23 Uhr) | Marek und Gundula im Zollhaus (Kamin bzw. Pult, dann Bett), Ruprecht in der Hütte (Kamin, dann Bett) |
| „Den Kreis halten“ vor dem Vertrag | ließ sich anwählen und gab nur den Hinweistext – jetzt erst nach dem Vertrag vorhanden (nach der Änderung nur über den Test abgesichert) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.14.0, ohne Konsolenfehler |

**Weiter nicht geprüft:** „Den Kreis halten“ am Folgetag; die Abreibe-Texte mit Geschichte und Arkanem; Spielstände
aus älteren Versionen im Browser (fehlende Aufträge gelten als nicht begonnen, fehlende Händler ergänzt die
Bereinigung – das deckt `tests/save.test.ts` ab); die Auftragskette ohne gesetzte Spielstände am Stück; die Räder
des Wagens nach der letzten Verkleinerung; alles, was in den Abschnitten zu Figuren und Oberfläche offen blieb
(weitere Völker und Frisuren, weiblicher Körperbau, Helme, schmale Fenster) sowie die Leistung auf echter Hardware.

## Inhalt, Schritt 4 „Die Straße lebt wieder“ (Version 2.13.0, 11. November 2026)

Umfang: Händler Marek (erscheint nach dem erneuerten Vertrag) mit Gespräch, Zurufen und eigenem Warenbestand, drei
neue Verbrauchsgüter, wiederholbare Nebentätigkeit am Steinkreis (einmal am Tag), Symbole der neuen Gegenstände.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 942 von 942 in 50 Suites, davon 2 neu; die Zahl der Händler im Spielstand (6 statt 5) ist in der Prüfung der Spielstände nachgezogen |
| Marek im Browser: vor dem Vertrag nicht da, danach am Zollhaus; Gespräch; Handel öffnet sich mit seinem Bestand | wie erwartet, ohne Konsolenfehler; `docs/bilder/salzfuhrmann.jpg` |
| „Den Kreis halten“ im Browser: im Kreis anwählbar, fünf Sekunden Arbeit, danach für diesen Tag erledigt | wie erwartet |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.13.0, ohne Konsolenfehler |

**Nicht geprüft:** Kauf und Verkauf bei Marek (das Fenster wurde geöffnet, nichts gekauft); die Wirkung der drei neuen
Waren beim Benutzen; dass „Den Kreis halten“ am nächsten Tag wieder geht und vor dem Vertrag gesperrt ist (nur über
die Bedingungen in den Tests abgesichert); die neuen Symbole der Gegenstände im Bild (nach dem letzten Bild
geändert); Mareks Abendplatz im Zollhaus; der Vertrag wurde im Test per Spielstand als erneuert gesetzt.

## Inhalt, Schritt 3 „Was Hadmar versprach“ (Version 2.12.0, 11. November 2026)

Umfang: Figur Ilvara (erscheint erst nach dem Lesen des Vertrags), Auftrag „Was Hadmar versprach“ (zwei Stufen,
drei Pfänder, zwei Enden), Erweiterung der Gespräche von Ruprecht, Gundula und Aldric, zwei Lesetexte, vier
Gegenstände, Folgen in Begrüßungen, Zurufen und Chronik.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 932 von 932 in 50 Suites: 3 neue in `tests/koehlerei.test.ts`, dazu die Inhaltsprüfungen über das neue Gespräch und den neuen Auftrag – sie fanden eine Bedingung, die es nicht gibt (Ende eines Auftrags abfragen); ersetzt durch ein eigenes Flag |
| Auftrag im Browser von Anfang bis Ende: Ilvara fehlt vor dem Lesen des Vertrags und steht danach im Kreis; Annahme; Abschrift bei Gundula; Glut bei Ruprecht erst nach erledigtem Meiler (vorher eigener Text); Siegel bei Aldric; Erneuerung mit Ende „Mehr, als verlangt war“ | Stufen gather → renew, alle drei Pfänder abgegeben, Amulett und Belohnung erhalten, ohne Konsolenfehler |
| Ilvara im Gespräch am Steinkreis | steht zwischen den Steinen; `docs/bilder/hadmars_vertrag.jpg` |
| Zollbuch im Zollhaus | als Lesestoff auswählbar |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.12.0, ohne Konsolenfehler |

**Nicht geprüft:** das Ende „Wie Hadmar ihn schloss“ im Browser (nur über die Inhaltsregeln abgesichert); die
geänderten Begrüßungen und Zurufe nach dem Abschluss im Bild; das Kerbholz in der Köhlerhütte (Lage über dem
Schrank, ob es sich anwählen lässt); das Tragen des Amuletts; der Weg dorthin ohne Hilfen – im Test wurde der
gelesene Vertrag per Spielstand gesetzt und der „Kalte Meiler“ per Spielstand als erledigt markiert, statt alle
vier Aufträge am Stück zu spielen.

## Inhalt, Schritt 2 „Steinkreis, Zollhaus, Kohle für die Esse“ (Version 2.11.0, 11. November 2026)

Umfang: zwei neue Orte (Steinkreis im Südforst, Altes Zollhaus), ein begehbares Haus, Bewohnerin Gundula, Aufträge
„Die schweigenden Steine“ (drei Stufen, zwei Enden) und „Kohle für die Esse“, drei Auftragsgegenstände, Weltobjekt
Steinkreis, Erweiterung der Gespräche von Ruprecht und Thorgrim.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 920 von 920 in 50 Suites: 4 neue in `tests/koehlerei.test.ts`, dazu laufen die Inhaltsprüfungen jetzt auch über die neuen Aufträge und Gespräche; Inhaltsregeln und Kollisionsprüfung der Innenräume (Tür frei, Wände geschlossen) gelten auch für das Zollhaus – dort stand zuerst eine Kiste vor der Tür |
| „Die schweigenden Steine“ im Browser: Start bei Ruprecht (Kohlestift), Ankunft am Kreis, Abreiben am Mittelstein, Lesen bei Gundula, Ende „Archiv“ | Stufen find → rub → read, Abschluss mit Belohnung, ohne Konsolenfehler |
| „Kohle für die Esse“ im Browser: Start bei Ruprecht nach erledigtem Meiler, Abgabe bei Thorgrim in der Schmiede | Abschluss mit Belohnung, Sack abgegeben |
| Orte im Bild: Pfad und Steinkreis, Zollhaus außen und innen, Gundula im Gespräch | stehende Steine auf der Hügelkuppe, Zollhaus an der Straße begehbar und eingerichtet; `docs/bilder/steinkreis_zollhaus.jpg` |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.11.0, ohne Konsolenfehler |

**Nicht geprüft:** das zweite Ende („Wer den Kreis hält“, Abgabe bei Ruprecht) im Browser – es ist nur über die
Inhaltsregeln der Tests abgesichert; die Abreibe-Texte mit Geschichte und Arkanem (gespielt wurde ein Kämpfer ohne
diese Talente); der Steinkreis aus der Nähe und von allen Seiten (gesehen: vom Pfad aus, die Steine stehen am Hang und
sind deshalb tief gegründet); die Farbe der Steine nach der letzten Aufhellung; Gundulas Tagesablauf über einen
ganzen Tag (gesehen: vormittags am Schlagbaum); für die Kohlelieferung wurde der „Kalte Meiler“ im Test per
Spielstand als erledigt gesetzt (der Auftrag selbst ist in 2.10 durchgespielt).

## Inhalt, Schritt 1 „Köhlerei am Südforst“ (Version 2.10.0, 11. November 2026)

Umfang: neuer Ort mit Pfad, begehbare Köhlerhütte, Bewohner Ruprecht mit Gespräch, Tagesablauf und Zurufen,
Auftrag „Kalter Meiler“ (drei Stufen), Gegenstand Zunderschwamm, Weltobjekt Kohlenmeiler.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 906 von 906 in 50 Suites, davon 4 neu; die Inhaltsregeln (Flags, Optionslängen, Abschiede, Belohnungen, Zurufe je Bewohner) gelten auch für die neuen Inhalte |
| Auftrag im Browser von Anfang bis Ende: Ruprecht ansprechen, annehmen, Zunderschwamm im Südforst aufnehmen, Meiler entzünden (Wegwahl mit und ohne Naturkunde), melden | Stufen gather → light → report, Abschluss „Weißer Rauch“, Zunder verbraucht, Belohnung vergeben, ohne Konsolenfehler |
| Meiler vor dem Sammeln benutzen | bleibt kalt, die Stufe wird nicht übersprungen (der Hinweistext selbst wurde nicht im Bild angesehen) |
| Ort im Bild: Pfad, Hütte außen und innen, Meiler, Karte | Hütte begehbar und eingerichtet, Meiler als erdgedeckte Kuppel, Ort mit Pfad und Namen auf der Karte; `docs/bilder/koehlerei.jpg` |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.10.0, ohne Konsolenfehler |

**Nicht geprüft:** Ruprechts Tagesablauf über einen ganzen Tag (gesehen: vormittags am Meiler; der Weg in die
Hütte und ins Bett ist nur über die Wegpunkte in den Tests abgesichert); die Zurufe im Vorbeigehen; drei der fünf
Fundorte einzeln (aufgenommen wurde einer, zwei kamen im Test per Spielstand dazu); das Gespräch in allen Zweigen
(gespielt: Angebot, Annahme, Abschluss); alte Spielstände aus 2.9 mit dem neuen Auftrag (er gilt dort als nicht
begonnen, das ist nicht eigens geladen worden).

## Aufwertung, Schritt 8 „Haare: Locken statt Zacken“ (Version 2.9.0, 11. November 2026)

Umfang: Breitenverlauf der Haarsträhnen (rund auslaufend statt spitz), für alle Frisuren aus Büscheln.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 893 von 893 in 49 Suites, davon 1 neu (Breitenverlauf: stetig, fallend, rund auslaufend) |
| Dreiecksbudgets der Köpfe und Figuren | eingehalten (keine neue Geometrie) |
| Köpfe in der Heldenerschaffung: Mensch, Hochelf, Zwerg, Halbelf, alt und neu nebeneinander | Haar liest sich als weiche, überlappende Locken; Pony mit runden Enden; keine Lücken zur Kopfhaut; `docs/bilder/straehnen_vergleich.jpg` |
| Schankraum am Abend (Gäste, Hutträger) auf diesem Build | Gäste und Hutträger wie zuvor: der Hut sitzt, kein Haar stößt sichtbar durch (aus Spielentfernung angesehen) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.9.0, ohne Konsolenfehler |

**Nicht geprüft:** die übrigen sechs Völker und die nicht voreingestellten Frisuren (wild, kurz geschoren, Zopf,
Dutt, Pferdeschwanz) im Bild; die Stufe Mittel aus der Nähe (dort hat jede Strähne weniger Stützstellen, das runde
Ende ist gröber); weiblicher Körperbau.

## Aufwertung, Schritt 7 „Köpfe: Gesichtsform und Strähnen“ (Version 2.8.0, 11. November 2026)

Umfang: stärkere Verjüngung des Unterkiefers, schmaleres Kinn, deutlichere Wangenknochen, tiefere Schläfen (nicht
bei Orks und Zwergen); flacher gestufte Haarlagen.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 892 von 892 in 49 Suites, davon 1 neu (Kieferverjüngung und Kinnbreite je Volk) |
| Dreiecksbudgets der Köpfe und Figuren | eingehalten (keine neue Geometrie) |
| Köpfe in der Heldenerschaffung: Mensch, Hochelf, Zwerg, Halbelf, alt und neu nebeneinander | Gesicht läuft bei Mensch, Elf und Halbelf sichtbar zum Kinn zu, Zwerg unverändert; Bart, Mund und Haaransatz sitzen; `docs/bilder/schaedel_vergleich.jpg` |
| Gespräche mit Berthold und Aldric auf diesem Build | Gesichter ohne Lücken, Bart und Mund sitzen auf der schmaleren Kinnlinie, Blickkontakt wie in 2.6 |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.8.0, ohne Konsolenfehler |

**Nicht geprüft:** die übrigen sechs Völker im Bild (Waldelf, Halbling, Gnom, Tiefling gehen über dieselbe Formel;
Ork und Drachengeborener sind nicht betroffen), weiblicher Körperbau, die Gesichtsvorlagen mit breitem Kiefer, Helme
und Kapuzen auf der schmaleren Kinnlinie sowie Vollbärte anderer Formen als der des Menschen im Bild.

## Aufwertung, Schritt 6 „Köpfe: Haare, Locken, Ohren“ (Version 2.7.0, 11. November 2026)

Umfang: vollere Haare (fünf Frisuren), Ringellocken statt abstehender Haken, größere runde Ohren, mehr Wangenröte.
Die Schädelform und der Aufbau der Strähnen sind unverändert.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 891 von 891 in 49 Suites, davon 1 neu (Haarvolumen: Reihenfolge der Frisuren, Grenze für füllige Frisuren unter Kopfbedeckungen) |
| Dreiecksbudget der Köpfe (Fern ≤ 0,8 k, Mittel ≤ 3,5 k, Fein ≤ 9 k) für alle Völker, Frisuren und Bärte | eingehalten – erst nach Kürzen: mit 56 Locken lag Gnom mit Locken und Schnurrbart bei 9 068, jetzt 34 rundere Locken |
| Köpfe in der Heldenerschaffung, alle zehn Völker, alt und neu nebeneinander | Haare sichtbar voller, Locken liegen als Ringe auf dem Haar, runde Ohren deutlicher, keine Lücken oder Durchstoßungen; `docs/bilder/koepfe_vergleich.jpg` |
| Hüte und Mützen auf den volleren Haaren: Schankraum am Abend | der Hut sitzt, kein Haar stößt sichtbar durch, niemand schwebt (ein Hutträger unter sieben Gästen, aus Spielentfernung angesehen) |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.7.0, ohne Konsolenfehler |

**Nicht geprüft:** Frisuren, die in der Heldenerschaffung nicht voreingestellt sind (Zopf, Dutt, Pferdeschwanz,
wild, kurz geschoren) – gesehen wurde je Volk die Standardfrisur mit männlichem Körperbau. Locken in den Stufen
Mittel und Fern (dort Kugeln, unverändert bis auf das Volumen). Helme und Kapuzen einzeln; dafür gibt es die
Prüfseite `dev/characters.html`.

## Aufwertung, Schritt 5 „Heldenvorschau und Gesprächsbild“ (Version 2.6.0, 10. November 2026)

Umfang: gerenderte Heldenvorschau in Inventar und Heldenbogen, Porträt im Stufen-Medaillon des HUD, engere
Schulterkamera im Gespräch, verblassende Tastenhinweise.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 890 von 890 in 49 Suites, davon 3 neu (Kamera der Standbilder für alle Völker, Brustbild, Ausschnitt) |
| Heldenvorschau im Browser auf „Hoch“ und auf „Niedrig“: Inventar, Heldenbogen (Reiter Ausrüstung), HUD | Figur vollständig im Bild, mit Rüstung, Schwert und Schild; Medaillon zeigt das Gesicht, Stufe als Marke; auf beiden Stufen; `docs/bilder/heldenvorschau.jpg` |
| Umhang im Inventar ablegen | Vorschau zeigt die Figur danach ohne Umhang |
| Bild der Welt nach der Aufnahme (nach dem Schließen des Inventars angesehen) | normales Weltbild; die Aufnahme liegt im selben Durchlauf vor dem Bild der Welt, das den Puffer überschreibt |
| Gespräch mit Berthold, alt und neu | Gegenüber deutlich größer, Gesicht lesbar, Kopf der eigenen Figur im Vordergrund etwa gleich groß; `docs/bilder/dialog.jpg` |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.6.0, ohne Konsolenfehler |

**Nicht geprüft:** die Vorschau für andere Völker als den Menschen (Kamera und Ausschnitt sind für alle zehn Völker
nur gerechnet, nicht angesehen), für sehr schmale Fenster und nach dem Laden eines Spielstands aus dem Hauptmenü
(dort entsteht das Bild beim ersten Bild der Welt; der einmalige Aufbau der Studiofigur wurde nicht gemessen). Das
engere Gesprächsbild wurde im Schankraum angesehen, nicht in engen Räumen wie dem Stollen oder mit sitzenden
Gesprächspartnern; der Browser-Test führt dort Gespräche, prüft aber nicht den Bildausschnitt. Das Verblassen der
Tastenhinweise nach 30 Sekunden wurde nicht abgewartet.

## Aufwertung, Schritt 4 „Figuren 2 und Oberfläche 1“ (Version 2.5.0, 10. November 2026)

Umfang: Umhang neu aufgebaut (Schulterkragen und Rückenbahn in Falten), Augen größer und runder ohne Schielen,
Blickkontakt auf Augenhöhe, Lider je Stimmung weniger zusammengekniffen, abfallende Schultern und rundere Brust;
Übersichtskarte im HUD, gezeichnete Karte, Gespräche ohne Lebensanzeige, Inventar und Handel ohne leere Felder.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 887 von 887 in 48 Suites, davon 10 neu (Rumpfquerschnitte aller Völker, Breite der Umhangbahn, Ruheblick und Lidschluss, Lider je Ausdruck, Lage auf der Übersichtskarte, Einstellung) |
| Dreiecksbudgets der Figuren (Fern ≤ 3 k, Mittel ≤ 9 k, Fein ≤ 25 k) mit dem neuen Umhang | eingehalten – erst nach Kürzen: der erste Entwurf lag bei 9 228 (Mittel) bzw. 25 188 (Fein) für Zwerg in Lederrüstung |
| Umhang im Spiel: Rückansicht im Stand, von der Seite, im Lauf; alt und neu nebeneinander | Arme, Schulterplatten und Schild sichtbar, Falten lesbar, nichts sticht durch; `docs/bilder/umhang_vergleich.jpg` |
| Gesichter: Heldenerschaffung für Mensch, Elf, Zwerg, Ork, Halbling und Tiefling; Gespräch mit Berthold, alt und neu | Augen größer und rund, Iris mittig, Blick zum Gegenüber statt nach unten; keine Lücken an Lidern oder Augenhöhlen; `docs/bilder/augen_vergleich.jpg` |
| Übersichtskarte im Browser: Marktplatz in zwei Blickrichtungen, Flussufer, Schankraum | dreht mit der Blickrichtung; Nordmarke und Auftragsraute liegen in derselben Richtung wie N und Stern auf dem Kompass (Marktplatz, Blick nach Norden); im Innenraum gedämpft; Klick öffnet die Karte; `docs/bilder/uebersichtskarte.jpg` |
| Übersichtskarte abschalten (Einstellungen → Anzeige) | verschwindet, der verfolgte Auftrag rückt nach oben, Wahl wird gespeichert |
| Gespräch: sichtbare HUD-Teile | Lebensanzeige und Übersichtskarte ausgeblendet, Uhrzeit, Ort und Gold bleiben und rücken an den Rand; `docs/bilder/dialog.jpg` |
| Gezeichnete Karte, Inventar und Handel im Bild | Karte scharf auch vergrößert (`docs/bilder/karte.jpg`); Detailfeld in Inventar und Handel von Anfang an gefüllt |
| Browser-Test `npm run e2e` (Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.5.0, ohne Konsolenfehler |

**Nicht geprüft:** Umhänge an Bewohnern mit Rock oder Gewand, an Drachengeborenen und Tieflingen (Schwanz) und in
allen Längen einzeln im Bild – gesehen wurde der Reiseumhang am Kämpfer; die Hüllkurve um Rock und Schwanz ist die
bisherige. Ob Hände beim Rennen die Kanten der Rückenbahn durchstoßen, wurde nur im Gehen angesehen. Die größeren
Augen wurden an sechs Völkern mit männlichem Körperbau geprüft, nicht an allen Gesichtsvorlagen. Die Kosten der
Übersichtskarte sind nicht gemessen, weder hier noch auf echter Hardware (gezeichnet wird höchstens zwölfmal je
Sekunde und nur bei Bewegung). Schmale Fenster unter 1180 Pixel Breite (Übersichtskarte kleiner, Uhr darunter)
wurden nicht im Bild geprüft.

## Aufwertung, Schritt 3 „Figuren und Tastenbelegung“ (Version 2.4.0, 10. November 2026)

Umfang: Proportionen der Figuren (Kopf × 1,13, Schultern × 0,93, Hals × 0,9 – `FIGURE_STYLE`), frei wählbare
Tastenbelegung für 14 Aktionen mit Beschriftung in HUD, Hilfe, Hinweis und Tipps.

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 877 von 877 in 46 Suites, davon 6 neu (Regeln der Belegung, Tausch, gespeicherte Belegung prüfen, Beschriftung, Tipps) |
| Figuren im Bild: Heldenerschaffung, Ganzkörper und Gesicht für Mensch, Zwerg, Hochelf und Ork, alt und neu nebeneinander | Köpfe größer, Hals und Schultern schmaler; Haare, Bärte, Kragen und Schulterplatten sitzen; `docs/bilder/figuren_vergleich.jpg` |
| Hüte und Mützen auf den größeren Köpfen: Schankraum am Abend mit acht Gästen | sitzen (Hut, Kappe, Haube); niemand schwebt über Bank oder Hocker |
| Tastenbelegung im Browser: Interagieren auf F legen, F5 wird abgelehnt, Esc bricht die Erfassung ab (Fenster bleibt offen), Rennen auf Q tauscht mit Heiltrank, Belegung wird gespeichert | wie erwartet; `docs/bilder/tastenbelegung.jpg` |
| Im Spiel mit geänderter Belegung: E spricht nicht mehr an, F öffnet das Gespräch, Bewegung und Hilfe (F1) laufen | wie erwartet, ohne Konsolenfehler |
| Browser-Test `npm run e2e` (Standardbelegung; Automatik wählt „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch) | 31 von 31 |
| Finale der Hauptgeschichte im Spiel (Wiederholung auf diesem Build) | Sternenherz, Bericht, Chronik: Ende „dawn“, ohne Konsolenfehler |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.4.0 |

**Nicht geprüft:** Figuren mit weiblichem Körperbau, die übrigen sechs Völker und alle Rüstungen einzeln im Bild
(die Proportionen gelten für alle über dieselbe Formel; gesehen wurden vier Völker in Kettenhemd und die Gäste im
Schankraum). Helme und Kapuzen wurden nicht einzeln angesehen – dafür gibt es die Prüfseite `dev/characters.html`. Die Tastenbeschriftung nach Tastaturlayout
wurde nur in den Tests geprüft (der Testbrowser meldet kein Layout).

## Aufwertung, Schritt 2 „Hauptgeschichte, Angeln und Kochen“ (Version 2.3.0, 10. November 2026)

Umfang: Hauptgeschichte `q_main` mit vier Ausgängen und Epilog in der Chronik, Angeln am Silberlauf, Kochen bei
Rosa; dazu Wege-Effekte und Wartezeit für Welt-Aktionen. Die Grafik ist gegenüber 2.2.0 unverändert bis auf zwei
neue Modelle (Sternenherz, Angelstelle).

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 871 von 871 in 45 Suites, davon 18 neu (Hauptgeschichte: Ablauf über die echten Dialoge und das Sternenherz, alle vier Ausgänge, Epilog; Angeln: Stelle, Stunde, einmal am Tag, Lohn; Kochen) |
| Inhaltsprüfungen der bestehenden Tests | haben sechs Fehler in den neuen Inhalten gefunden, alle behoben: Flags ohne Setzer, zu lange Gesprächszeile, Gaben ohne Sperre gegen Wiederholung, Etiketten ohne Klammern, fremdes Flag in Jaspers Dialog, Gesprächsknoten ohne Abschied |
| Angepasste Tests | drei: Auftragsliste um `q_main` ergänzt, Zähler „Aufträge x/9“ statt x/8, Flag-Sammlung berücksichtigt Wege-Effekte |
| Browser-Test `npm run e2e` (Automatik wählt unter Software-WebGL „Niedrig“; Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (Volk Mensch; die Automatik darf abstufen) | 31 von 31 |
| Finale im Spiel (Stufe „Hoch“): Sternenherz in der Schatzkammer benutzen (Wartezeit), Bericht bei Aldric, Chronik öffnet sich | Stufe wechselt auf „report“, Ende „dawn“, Belohnung 80 Gold, Chronik erscheint; ohne Konsolenfehler |
| Angeln im Spiel: alle drei Stellen mit Taste E, je zur passenden Stunde | Bachforelle, Flusskrebs und Hecht gefangen; ohne Konsolenfehler |
| Kochen im Spiel: Rosa ansprechen, Rezeptkarte, Hechtklößchen | Hecht und 3 Gold gegen das Gericht; gesperrte Zeilen nennen die fehlende Zutat |
| Einzeldatei per `file://` | startet ohne Netz als Version 2.3.0 |

Die beiden Browser-Tests, das Finale und das Angeln liefen auf dem Build vor einer letzten Textkorrektur
(„2 Rotaugen“ statt „2 Rotauge“ auf Rosas Karte); auf dem ausgelieferten Build wurden Unit-Tests, der Browser-Test
auf „Niedrig“, das Kochen und die Einzeldatei wiederholt.

**Befund während der Arbeit:** Das Sternenherz ließ sich zunächst nicht anwählen – sein eigener Kollisionskörper
verdeckte die Sicht auf den Interaktionspunkt in seiner Mitte. Behoben: Der Körper blockiert den Weg, aber nicht die
Sicht (`blocksView: false`, wie beim Käfig).

**Nicht geprüft:** Die vier Ausgänge sind im Spiel selbst nur für „Morgenlicht“ durchgespielt; die übrigen drei
laufen in den Unit-Tests über dieselben Dialoge und dieselbe Welt-Aktion. Der Weg durch den Stollen bis zur
Schatzkammer (Felsbrocken, Zwergenmauer) wurde im Browser-Lauf per Spielstand übersprungen.

## Aufwertung, Schritt 1 „Licht und Tiefe“ (Version 2.2.0, 10. November 2026)

Umfang: Umgebungsverdeckung und Schärfentiefe im Gespräch in der Nachbearbeitung (nur „Hoch“), dichtere Wiese auf
„Hoch“. „Mittel“ und „Niedrig“ sind unverändert (keine neuen Durchgänge, gleiche Budgets).

| Prüfung | Ergebnis |
|---|---|
| TypeScript strict | ohne Fehler |
| Unit-Tests | 852 von 852 in 43 Suites (ein Test angepasst: Gras-Budget je Stufe statt nur für „Hoch“) |
| Produktions-Build | Hauptskript 2 135 kB (vorher 2 124 kB), Einzeldatei 3,42 MB (vorher 3,41 MB) |
| Browser-Test `npm run e2e` (Chromium, Software-WebGL, Automatik wählt „Niedrig“, Völker Mensch und Ork) | 32 von 32, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Browser-Test mit Start auf „Hoch“ (`?quality=high`, Volk Mensch; die Automatik darf abstufen) | 31 von 31, ohne Konsolenfehler, ohne Netzwerkzugriff |
| Einzeldatei per `file://` auf „Hoch“ | startet ohne Netz, Verdeckung aktiv, ohne Konsolenfehler |
| Eigener Lauf auf „Hoch“ (1280×720, feste Auflösung): Hauptmenü, Heldenerschaffung, vier Szenen mit Verdeckung an/aus, zwei Gespräche (innen, außen) | ohne Konsolenfehler; Verdeckung und Schärfentiefe aktiv (Zähler `aoFrames`, `dofFrames`) |

Bilder: `docs/bilder/licht_und_tiefe_vergleich.jpg` (links 2.1.0, rechts 2.2.0: vor der Taverne, Markt, Feld) und
`docs/bilder/gespraech_schaerfentiefe.jpg` (Gespräch auf dem Markt mit Schärfentiefe).

**Kosten** (Produktions-Build, 1280×720, Stufe „Hoch“, Software-WebGL als Stellvertreter, Bildabstand im Median;
Streuung zwischen zwei Läufen derselben Fassung etwa ±5 %):

| Szene | 2.1.0 | 2.2.0 ohne Verdeckung | 2.2.0 mit Verdeckung | gesamt |
|---|---:|---:|---:|---:|
| Markt, Mittag | 1205 ms | 1287 ms | 1334 ms | +11 % |
| Vor der Taverne (Wiese) | 1160 ms | 1305 ms | 1365 ms | +18 % |
| Feld | 1320–1407 ms | 1454 ms | 1437 ms | +2…+9 % |
| Taverne innen, abends | 740 ms | 784 ms | 815 ms | +10 % |

Die Verdeckung allein kostet 4–10 % je Bild, die dichtere Wiese draußen 5–12 %. Die Schärfentiefe läuft nur im
Gespräch (drei Durchgänge in halber Auflösung).

**Nicht gemessen:** Zeiten auf einer echten Grafikkarte. Software-WebGL rechnet Pixelarbeit auf der CPU und
überzeichnet deren Anteil; ob „Hoch“ auf einer Mittelklasse-Grafikkarte 60 Bilder/s hält, zeigt erst der eingebaute
Leistungstest (Einstellungen → Grafik) auf der Zielhardware.

**Befund während der Arbeit:** Die erste Fassung der Verdeckung zeigte waagerechte Streifen auf ebenen Flächen
(Pflaster). Ursache: Die halbe Auflösung las die Tiefe genau auf Texelgrenzen der Tiefentextur, Position und Normale
passten dadurch nicht zusammen. Behoben durch Lesen an Texelmitten (`texelFetch`); im Differenzbild sind ebene
Flächen jetzt frei von Verdeckung.

## Statische Prüfung

- `npm run typecheck` (TypeScript 5.9, `strict`) – ohne Fehler.
- `npm run build` – Produktions-Build und eigenständige Einzeldatei werden erzeugt:
  `dist/assets/three-*.js` ≈ 0,6 MB, `dist/assets/index-*.js` ≈ 2,1 MB inklusive eingebettetem Textur-Worker
  (zusätzlich vorkomprimiert als `.gz`/`.br`), `dist/rollberry-world-standalone.html` ≈ 3,2 MB.

## Automatisierte Tests (Vitest, `npm test`) – 852 Tests in 43 Suites, alle bestanden

| Suite | Tests | Inhalt |
|---|---:|---|
| `hero_build.test.ts` | 9 | Heldenerschaffung: Werte, Leben, Talente, Fähigkeiten, Ausrüstung, Gold und Flags für **alle 360 Kombinationen** aus Volk × Klasse × Hintergrund; Bonustalent nur für Menschen; Heldenbogen; Rundlauf je Klasse/Hintergrund |
| `hero_levels.test.ts` | 11 | EP-Tabelle, Aufstieg 1 → 5 (Leben, Wert nach Wahl, neue Fähigkeiten auf 3/5, Verbesserungen auf 2/4), Magie verlängert Wirkungen, Volkseigenheiten |
| `hero_requirements.test.ts` | 15 | Hürden: Etiketten und Sperrgründe, Wege von Welt-Aktionen, Schlösser (Schlüssel, Knacken, Tüftler, Kraft), Fallen erkennen/entschärfen/auslösen, Verstecke finden |
| `hero_groups.test.ts` | 10 | Gefahren: zwölf Kreaturen laut Tabelle, Gruppen lösen (EP, Folgen, einmalig), Unterhandlung, Wiederkehr, Schaden mit Schutz, Bemerk-Radius (Schleichen, Nacht, Licht, Schwierigkeit) |
| `content_hero.test.ts` | 27 | Keine Würfel- oder Kampfreste in den Daten; jede Hürde hat einen Weg ohne Talent; **die vier neuen Aufträge werden mit verschiedenen Figuren über alle Lösungswege durchgespielt** (Wölfe vertrieben/beruhigt, Goblins verhandelt/bezahlt, Till befreit, Ritus) |
| `creatures_sim.test.ts` | 37 | Kreaturen: Ruhe, Bemerken mit Sichtlinie, Jagd, Berührung mit Rückstoß, Leine; jede Lösungsart (Kampfschrei, Beruhigen, Köder, Bannen, Funken, Rauch, Ritus, Unterhandlung), Späher-Alarm, Hinterhalt, Netze |
| `creatures_abilities.test.ts` | 14 | Fähigkeiten: Abklingzeiten, Wirkdauer, Sperrgründe, Tastenbelegung 1–4 / ab 5, Übersetzung in Kreatur-Wirkungen |
| `creatures_world.test.ts` | 5 | Mit den echten Regionsdaten: Gruppen ruhen auf begehbarem Grund, Goblins jagen entlang der Gänge, Wände verdecken die Sicht, Leine am Wolfsbau |
| `dungeon_layout.test.ts` / `dungeon_world.test.ts` | 16 / 17 | Silberstollen: Karte geschlossen und zusammenhängend, elf Zonen, Wegsuche, schaltbare Hindernisse, Fallen und Kreaturen auf begehbaren Zellen, vom Tor aus alles erreichbar, Anbindung ans Wegenetz |
| `dialog_scene.test.ts` | 9 | Gespräche: Stimmungen aller Dialoge, Mimik und weiche Übergänge, Lippenbewegung, Gesten, Texttempo, Antwortsymbole |
| `ambient_weather.test.ts` / `ambient_barks.test.ts` | 9 / 8 | Wetter deterministisch, weiche Übergänge, Nässe; Zurufe passend zu Zustand, Abklingzeiten |
| `perf_engine.test.ts` | 9 | Adaptive Auflösung, Schatten-Scheduler, Vegetations-Culling, Detailstufen |
| `perf2_b.test.ts` | 15 | Statische Chargen: Indizieren ohne Verlust, Zellen/Z-Ordnung, Detailklassen nach Größe, Reichweiten je Stufe mit Hysterese, Schattenauswahl, keine Allokationen |
| `perf2_n.test.ts` | 9 | Baum-Stufen und Impostoren, Gras-Ausdünnung, Schattenreichweiten der Natur, Partikelbudgets |
| `perf2_g.test.ts` | 11 | Qualitätsprofile, GPU-Einstufung (unbekannt → Mittel, Obergrenzen der Anhebung), automatische Qualität mit Sperrzeit, Rendern nach Bedarf, dynamische Auflösung mit MSAA→FXAA-Sparstufe, Einstellungs-Migration |
| `perf2_c.test.ts` | 8 | Figuren-LOD (Raten nach Entfernung/Sicht, Ausblenden), Einfrieren ruhender Skelette bitgenau, Schatten-Stellvertreter |
| `inventory.test.ts` | 46 | Kapazitätsregel, Stapeln, Überladen nur bei Belohnungen, Ausrüsten, Verbrauchsgüter, Ablegen/Aufheben, Erhaltungstests |
| `trade.test.ts` | 20 | Preisinvarianten für **alle** Händler × Gegenstände × Preismodifikatoren, Kauf/Verkauf, Fehlerfälle, Auffüllen |
| `quests.test.ts` | 23 | Start, Stufenkaskade, Tagebuch, Belohnung (Gold, EP, Gegenstände) genau einmal, Ausgänge, Gruppenziele |
| `dialog.test.ts` / `dialogs_d2.test.ts` | 34 / 66 | Dialogsystem (Textvarianten, Platzhalter, gesperrte Optionen mit Grund, Effekte) und Dialogstruktur der Bewohner |
| `save.test.ts` | 27 | Rundlauf, beschädigte/manipulierte/neuere Stände, **Migration v1 → v2** mit nachgeholter Heldenerschaffung, Bereinigung, stabile Flag-Reihenfolge |
| `content.test.ts` | 174 | Referenzielle Integrität aller Inhalte, Erreichbarkeit aller Dialogknoten, **Durchspielen der vier Dorfaufträge mit allen Ausgängen** |
| `newgame_time_stats.test.ts` | 17 | Neues Spiel, Zeitablauf, Schlafen, Werte |
| `collision.test.ts` / `navigation.test.ts` / `schedule.test.ts` | 33 / 21 / 9 | Kollision, Erreichbarkeit aller Tagesablauf-Knoten, Tagesabläufe |
| `walk.test.ts` | 8 | Begehbare Flächen (Rechteck, Drehung, Rampe, Schacht, Handles, Zellindex); **keine Treppe ins Nichts**: jede Innentreppe hat einen begehbaren Übergang, Ankunftspunkte liegen außerhalb des Gegen-Auslösers, Bodenaussparungen decken die Treppenschächte |
| `look_f1.test.ts` | 11 | Köpfe: Dreiecksbudget je Stufe über alle Völker, Frisuren, Bärte und Kopfbedeckungen; gleiche Gesichtsknoten in allen Stufen; Lidschluss |
| `look_f2a.test.ts` / `look_f2b.test.ts` | 14 / 9 | Figuren-Detailstufen: Umschalten am selben Skelett, Fein erst bei Bedarf, Schatten-Stellvertreter nie fein, Stufenwahl mit Hysterese; Budgets ≤ 3 k / 9 k / 25 k über alle Kombinationen, höchstens 4 Drawcalls, gleicher Umriss, Fingerknochen und Griffposen, Oberflächenkanäle |
| `look_k.test.ts` | 16 | Kreaturen: Budgets und Drawcalls je Art und Stufe, Stufenwahl mit Hysterese |
| `look_w.test.ts` / `look_n2.test.ts` | 8 / 8 | Texturen und Detailstufen der Bauten; Boden, Bäume, Himmel und Farbabstimmung |
| `look_budget.test.ts` | 3 | Feinstufen-Budget: höchstens n Figuren gleichzeitig fein, die nächsten zuerst, ohne Hin-und-her |
| `look_light.test.ts` | 1 | Gesichtslicht im Gespräch belegt einen Platz des Punktlicht-Pools; die Zahl der Lichter bleibt gleich |
| `autoraise.test.ts` | 6 | Automatische Anhebung: erst nach 30 s Reserve, nie ohne GPU-Messung, bei knapper Reserve, hoher CPU-Last oder reduzierter Auflösung; Rücknahme bei nicht bestandener Bewährung, danach gesperrt |
| `onboard.test.ts` | 14 | Onboard-Grafik: Bau-Atlas (Ebenen, Ausschlüsse, verschieden getönte Materialien in einer Charge mit Vertex-Farben), gemeinsame Figurenmaterialien (eigener Satz nur hervorgehoben), feste Lichterzahl mit Laterne/Lichtkugel/Gesichtslicht im Pool, gedrosselte Schattenkarte je Stufe, Pixelbudget, übersprungene Matrizen ausgeblendeter Teile, Kleinkram-Sichtgrenze, dynamische Auflösung nach GPU-Zeit (senkt nicht bei CPU-Last, steigt bei freier GPU, wachsende Sperre; Anhebung bei freier GPU wird zurückgenommen, wenn sie das Bild verlangsamt), schnelle Polylinien-Abstände |
| `quickwins.test.ts` | 7 | FXAA als Standard und MSAA-Einstellung; Vorbau der feinen Stufe in ≥ 4 Teilschritten mit identischem Ergebnis, Verwerfen bei Neuaufbau; vereinfachte Materialien für mittlere/ferne Figuren; Augen-Glanzlichter als eigener Kanal; warme Innenraum-Abstimmung; halbe Texturgröße auf Mittel/Niedrig |
| `quickwins2.test.ts` | 16 | Bedienung: Einstiegsauftrag (startet, endet selbsttätig beim ersten Gespräch genau einmal, zählt nicht zum Fortschritt), Tipps (Priorität, nur einmal, gesperrte Hürde, Heiltrank-Text, keine Gewaltwörter), Kompass (≤ 3 Orte bis 90 m, keiner in Zielrichtung), Ausblenden der Figur (Abstände, von Wand herangezogen), Fähigkeiten-Vorschau (Tasten, Stufen, Drachengeborene), neue Einstellungen, Vorschaubilder der Spielstände (getrennt gespeichert, mit gelöscht, nur Bilder, Größengrenze) |
| `mechanics.test.ts` | 21 | Pflichtmechaniken: Bildratenbegrenzung (Auto 60/30, Akku, feste Wahl, Sperre nach 8 s unter 48 Bildern/s, 52 Bilder/s bleiben bei 60, Rückkehr nach 20 s Reserve mit und ohne GPU-Messung, kein Hin und Her, Ladepausen), sicherer Start (Abbruch beim Laden, früher Absturz, nur einmal, gesperrter/kaputter Speicher), nur ein spielender Tab (Sichern vor dem Lesen, Zeitlimit, ohne BroadcastChannel), Einstellungen „Bildrate“ und „Pause“ |

## Browser-Ende-zu-Ende-Test (`npm run e2e`)

Durchgeführt in Chromium (headless, Software-WebGL „SwiftShader“) gegen den Produktions-Build (`vite preview`), mit
echter Tastatur- und Mauseingabe auf der echten Oberfläche. Alle Anfragen an fremde Hosts werden blockiert und als
Fehler gewertet. 38 Prüfungen:

1. Laden und Hauptmenü ohne Konsolenfehler.
2. **Heldenerschaffung und Spielstart mit jedem der zehn Völker**, reihum mit allen sechs Klassen: Volk, Klasse,
   Hintergrund und bei Menschen Bonustalent wählen. Danach wird geprüft, ob Klasse, volles Leben und Bewegung
   stimmen, und es geht zurück ins Hauptmenü.
3. Volksspezifische Option (Tiefling-Hörner) wird übernommen.
4. Hauptdurchlauf (Mensch, Kämpfer): Startgold, Bonustalent und Heldenbogen.
5. Bewegung, Laufen und Kollision. Springen. Der Fluss ist nur über die Brücke passierbar.
6. Taverne betreten und verlassen. Schild lesen.
7. Dialog per Tastatur. Handel mit Fehlerfällen. Übernachten.
8. Die Aufträge „Met für den Goldenen Krug“, „Mondkraut für Mirella“, „Das Flüstern der Alten Warte“ (Runenrätsel,
   Gruft, Fluch, Entscheidung) und „Ein Brief für die Brückenwache“ werden vollständig gespielt.
9. Heilung im Tempel. Inventar: benutzen, ausrüsten, ablegen und aufheben.
10. **Dialog-Hürden:** Oswins Feilsch-Optionen tragen Etiketten. Ein fehlendes Talent ist gesperrt und nennt den Grund.
11. **Schleichen (X)** und Fähigkeitenleiste im HUD.
12. **„Heulen am Waldrand“:**
    - Am Wolfsbau wird die Figur bemerkt.
    - Der Kampfschrei vertreibt das Rudel; Gruppe gelöst, Ausgang „vertrieben“.
    - Bericht bei Ida.
13. **Stufenaufstieg** über das Fenster (Taste L, Wert wählen).
14. **Silberstollen:**
    - Tor mit Kraft öffnen.
    - Felsbrocken beiseite rollen.
    - Krummzahn bemerkt die Figur und bietet eine Unterhandlung an.
    - Tribut zahlen: Gruppe friedlich gelöst, Käfigschlüssel erhalten.
15. Tagebuch, Karte und Heldenbogen öffnen und schließen.
16. **Speichern, Seite neu laden, Laden:** Inventar, Quests, Händler, Figur, Held, Dialogzustand, Flags (inklusive
    Reihenfolge), Aufgesammeltes, Truhen, Zeit und Position sind identisch.
17. Export und Import. Beschädigte, manipulierte und „neuere“ Spielstände werden abgelehnt.
18. Nachtbeleuchtung.
19. Kein Konsolenfehler und kein Netzwerkzugriff nach außen.

**Ergebnisse:**

- **Erster Volllauf** (alle zehn Völker): 34 von 38 Prüfungen bestanden, Laufzeit ≈ 38 Minuten. Die vier
  Fehlschläge hatten zwei Ursachen:
  - **Ein Fehler im Spiel:** Beim Laden wurden die Identitäts-Flags `bg.*`/`class.*` neu einsortiert, sodass der
    Spielstand nach Speichern und Laden nicht mehr byte-gleich war. Behoben; der Unit-Test in `save.test.ts`
    deckt den Fall jetzt ab.
  - **Drei Fehler im Test selbst:** Bei Oswin wurde das Handelsfenster statt der Feilsch-Option gewählt (daraus
    folgte der Schleich-Fehlschlag), und eine Variable wurde nicht an den Browser übergeben. Behoben.
- **Nachlauf nach den Korrekturen** (Mensch, alle Prüfungen des Hauptdurchlaufs): 29 von 29 bestanden.
- **Nach der Leistungs-Überarbeitung:**
  - **Volllauf** mit allen zehn Völkern: **38 von 38 bestanden** in 6,7 Minuten statt ≈ 38. „Automatisch“
    erkennt Software-WebGL und wählt dort „Niedrig“.
  - **Lauf auf „Hoch“** (`?quality=high`, Mensch): **29 von 29 bestanden** in 5,8 Minuten. Geprüft wurden alle
    Aufträge, Silberstollen, Speichern/Laden, Nacht, ohne Konsolenfehler und ohne Netzwerkzugriff.

- **Nach der Treppen-Korrektur und der Verschönerung** (Mensch; zwei neue Prüfungen: alle Stufen, Treppen und
  Podeste in allen Bereichen mit der echten Spielphysik hinauf und hinunter, sowie die Treppe ins Obergeschoss mit
  echter Tastatursteuerung):
  - Automatisch (Software-WebGL → „Niedrig“): **31 von 31 bestanden** in 6,3 Minuten (Endstand mit Gesichtslicht).
  - „Hoch“ (`?quality=high`, feine Figuren im Spiel): **31 von 31 bestanden** in 10,3 Minuten, ohne
    Konsolenfehler.
- **Nach den Quick Wins** (Mensch): Automatisch/„Niedrig“ **31 von 31** in 6,3 Minuten, „Hoch“ **31 von 31** in
  7,3 Minuten (vorher 10,3 – FXAA statt MSAA). Treppen-Prüfgang: keine Fehler.
  - Treppen-Prüfgang über alle 21 Stufengruppen, das Gruftsiegel und beide Obergeschosse: keine Fehler.
- **Nach der Onboard-Grafik-Überarbeitung** (Mensch; Bau-Atlas, geteilte Materialien, Licht-Pool, Kleinkram-
  Sichtgrenze u. a.): Automatisch/„Niedrig“ **31 von 31** in 7,0 Minuten, „Mittel“ **31 von 31** in 6,3 Minuten,
  „Hoch“ **31 von 31** in 7,8 Minuten (teils parallel zu anderen Messungen), jeweils ohne Konsolenfehler.
  Mondkraut sammeln (Kleinkram-Sichtgrenze) und alle Interaktionen funktionieren. Treppen-Prüfgang auf „Mittel“:
  keine Fehler.
- **Nach Textur-Worker, Zeitscheiben und Pflichtmechaniken** (Bildratenbegrenzung, Kontextverlust, sicherer Start,
  Sichern beim Verlassen, Tab-Übernahme): Automatisch/„Niedrig“ **31 von 31** in 6,4 Minuten, „Mittel“ **31 von 31**
  in 6,8 Minuten, „Hoch“ **31 von 31** in 8,1 Minuten, jeweils ohne Konsolenfehler.
- **Nach den Quick Wins der Bedienung** (Einstiegsauftrag, Tipps, Einblendungs-Warteschlange, Fähigkeitenleiste mit
  Vorschau, Karte, Kompass, Spielstand-Bilder; die Prüfung der Leiste erwartet jetzt gelernte Fähigkeiten plus
  gesperrte Vorschau und keine leeren Plätze, die Prüfung des Gesprächs mit Berthold zusätzlich den Abschluss des
  Einstiegs): Automatisch/„Niedrig“ **31 von 31** in 6,7 Minuten, „Mittel“ **31 von 31** in 6,7 Minuten, „Hoch“
  **31 von 31** in 7,6 Minuten, ohne Konsolenfehler. Die Einzeldatei startet per `file://` ohne Netzwerkzugriff
  (Textur-Worker läuft auch dort).
- **Endlauf für die Übergabe 2.1.0** (zusätzlich: Auftragskarten warten während Gesprächen, Meldungen im Gespräch
  oben mittig): Automatisch/„Niedrig“ **31 von 31** (9,4 Minuten, parallel zum Prüflauf der Pflichtmechaniken),
  „Mittel“ **31 von 31** in 6,5 Minuten, „Hoch“ **31 von 31** in 7,0 Minuten; Pflichtmechaniken **16 von 16**.

### UX-Rundgang und Quick Wins (10. November 2026)

**Vorgehen:** Bildrundgang durch alle Fenster und Abläufe im Produktions-Build (SwiftShader) bei 1280×720,
1024×600 und 960×540 (Browser-Test mit Bildern): Hauptmenü, Heldenerschaffung (alle Reiter), Spielstart, HUD,
Inventar, Heldenbogen, Tagebuch, Karte, Hilfe, Pause, Spielstände, Einstellungen, Gespräch, Handel, Gruft,
Wolfsbau, Silberstollen, Stufenaufstieg, Nacht. Danach dieselben Ansichten nach den Änderungen.

| Befund vorher | Prüfung nachher |
|---|---|
| Am Wolfsbau lagen Auftragskarte, „Bemerkt!“ und Ortsbanner übereinander; im Stollen überdeckten Meldungen die Fähigkeitenleiste | Spielstart: erst Ortsbanner, dann Auftragskarte (Warteschlange); Wolfsbau und Stollen: Hinweis, Banner und Meldungen in getrennten Bereichen, Meldungen über der Leiste |
| Spielstart ohne Ziel | Auftrag „Ankunft in Eichenfurt“ verfolgt, Stern auf Kompass und Karte; Kompass zeigt „Berthold im Goldenen Krug · 70 m“; im Browser-Test aktiv bis zum ersten Gespräch, danach abgeschlossen |
| Figur verdeckte in Taverne und Gruft die halbe Sicht | bei 1,0 m Kameraabstand gerastert durchscheinend (Deckkraft 0,6), Bild geprüft |
| Kompass nachts voller unbeschrifteter Stecknadeln | Orte nur bis 90 m, höchstens drei; Ziel betont und beschriftet |
| Karte: Anlaufstellen nur beim Überfahren benannt, zwölfmal „Unentdeckter Ort“, leerer Streifen am Rand | Taverne, Laden, Schmiede, Kräuterstube, Tempel, Rathaus, Mühle beschriftet; „Noch 12 Orte unentdeckt“; kein leerer Rand |
| Lebensanzeige ohne Namen, EP ohne Zahl, sieben leere Plätze in der Leiste | „Alrik · Kämpfer“, „0 / 250 EP“, Leiste mit Kampfschrei und Vorschau „St. 3“/„St. 5“ |
| Heldenvorschau auf „Niedrig“ pixelig, Bonustalent-Hinweis doppelt und rot | Vorschau scharf; Hinweis einmal, als Hinweis (gelb) |
| Spielstände ohne Bild und Fortschritt | Bild der Szene, „Stufe 1 · Aufträge 0/8“ |
| Handel bei 960×540: leeres Detailfeld nahm ein Drittel der Höhe | Listen über die volle Höhe, Detailfeld erst mit Auswahl |
| — | Einstellungen: Oberflächengröße (115 % geprüft), Tipps, Blitze abschwächen, Rennen umschalten |
| Im Gespräch lagen Meldungen über dem Namensschild, Auftragskarten über der sprechenden Figur (Bilder für die Doku, 1280×720) | Meldungen oben mittig; Auftragskarte erscheint erst nach dem Gespräch (geprüft: im Gespräch unsichtbar, danach sichtbar) |

Nachgeprüft bei 1024×600: alle neun Reiter der Heldenerschaffung vollständig lesbar (kein abgeschnittener Text),
Bedienhinweis der Bühne liegt nicht mehr unter den Knöpfen. Offen: In sehr kleinen Fenstern (960×540) verdeckt das
Gesprächsfenster die sprechende Figur teilweise.

### Pflichtmechaniken im Browser (10. November 2026)

Eigener Prüflauf gegen den Produktions-Build (Chromium headless, SwiftShader, echte Oberfläche, zwei Tabs im selben
Browserprofil und ein frisches Profil): **16 von 16 bestanden**, ohne Seitenfehler.

| Prüfung | Ergebnis |
|---|---|
| Einstellungen zeigen „Bildrate“ (Auto/30/60/Frei) und „Pause bei Fensterwechsel“ | ✔ |
| Bildrate 30 wirkt sofort (Obergrenze 30, Grund „Einstellung“) und wird gespeichert; Auto → 60 | ✔ |
| Startmarkierung steht nach dem Hauptmenü auf „läuft“ | ✔ |
| Grafikkontext verlieren (`WEBGL_lose_context`): erkannt, währenddessen kein Bild; nach 2 s zurück, Shader neu übersetzt, Spiel zeichnet weiter, Kontext aktiv | ✔ (3 Prüfungen) |
| Tab verborgen: Spielstand sofort gesichert, Pausenmenü offen, Startmarkierung entfernt; zurück: Markierung wieder gesetzt | ✔ (4 Prüfungen) |
| Zweiter Tab setzt fort: erster Tab sichert vorher, ruht mit „In einem anderen Tab geöffnet“, speichert danach nicht mehr | ✔ (3 Prüfungen) |
| Sicherer Start nach abgebrochenem Laden (`?quality=medium`): startet auf „Niedrig“, dynamische Auflösung an, Hinweis „… vorsichtshalber auf ‚Niedrig‘ …“ | ✔ |
| Keine Seitenfehler in allen drei Tabs | ✔ |

Die Logik dahinter (Bildratenbegrenzung mit Sperre, Rückkehr und „kein Hin und Her“, sicherer Start inklusive
gesperrtem Speicher, Tab-Übernahme mit Zeitlimit für eingefrorene Tabs, Einstellungen) prüft
`tests/mechanics.test.ts`.

Die Aufträge „Verschollen im Stollen“ (Till befreien) und „Ruhelose Gebeine“ (Ritus) werden nicht im Browser,
sondern über die echte Spiellogik in `content_hero.test.ts` mit allen Lösungswegen durchgespielt.

## Visuelle Prüfung

Screenshots wurden während der Entwicklung aufgenommen und begutachtet:

- Heldenerschaffung (alle Völker), Heldenbogen, Stufenaufstieg
- Fähigkeitenleiste mit Abklingzeit
- Wolfsbau (bemerkt, Kampfschrei mit Effekt, vertrieben)
- Silberstollen (Eingang, Gänge, Unterhandlung)
- filmische Gespräche (Schuss/Gegenschuss, Namensschild, Etiketten)
- Wetter (Regen, Nebel, Gewitter)
- Tag und Nacht

Für Kreaturen und Dialogkamera gibt es die Testseiten `dev/creatures.html` und `dev/dialog.html`.

Für die Verschönerung wurden je Bereich Vorher/Nachher-Bilder aufgenommen und begutachtet (headless, 1280×720):
alle zehn Völker in Nahaufnahme und Ganzkörper in allen drei Detailstufen, Hände und Griffposen, Kleidung und
Ausrüstung, Mimik und Lidschluss, alle zwölf Kreaturen, Markt, Gassen, Gebäude aus der Nähe, alle Innenräume
einschließlich der Obergeschosse, Silberstollen, Wald und Tageszeiten. Prüfseiten: `dev/look_heads.html`,
`dev/look_body.html`, `dev/characters.html?tier=0|1|2`, `dev/monsters.html?tier=…`.

## Leistung

### Vorgehen

1. **Messen:** Bildabstand, Drawcalls, Dreiecke und CPU-Profil des echten Spiels je Szene. Messlauf
   `bench.mjs`; Messsonde `window.__game.debug.perf()`.
2. **Ursachen eingrenzen:** Einzelne Teile wurden abgeschaltet (Markt, 960×540, Basis 2074 ms):

   | abgeschaltet | Ersparnis |
   |---|---:|
   | Gebäude und Requisiten | −850 ms |
   | Gelände | −400 ms |
   | 9 von 10 Punktlichtern | −300 ms |
   | Bäume | −230 ms |
   | Transparentes | −180 ms |
   | Schatten | −170 ms |
   | Gras | −165 ms |

   Die halbe Auflösung spart 910 ms. Der Hauptthread wartete fast nur auf die GPU (JS ≈ 10–20 ms je Bild).
3. **Umsetzen** in vier Bereichen; siehe README, Abschnitt „Leistung“.
4. **Vergleichen:** alter und neuer Build nacheinander auf derselben Maschine, gleiche Szenen und Einstellungen.
   Die adaptive Auflösung war aus, die Welt wurde in der jeweiligen Stufe gebaut.

### Ergebnis (Produktions-Build, 1280×720, SwiftShader, Bildabstand im Median)

| Szene | Hoch vorher → nachher | Mittel vorher → nachher | Niedrig vorher → nachher |
|---|---|---|---|
| Hauptmenü | 3100 → 656 ms (−79 %) | 2594 → 572 ms (−78 %) | 1190 → 314 ms (−74 %) |
| Markt, Mittag | 3109 → 1975 ms (−36 %) | 3053 → 1084 ms (−64 %) | 1354 → 523 ms (−61 %) |
| Markt, gehend | 3199 → 1953 ms (−39 %) | 2546 → 1121 ms (−56 %) | 1326 → 486 ms (−63 %) |
| Markt, Nacht mit Gewitter | 2985 → 2164 ms (−28 %) | 2483 → 1154 ms (−54 %) | 1307 → 552 ms (−58 %) |
| Wolfsbau | 1843 → 1297 ms (−30 %) | 1506 → 726 ms (−52 %) | 712 → 397 ms (−44 %) |
| Taverne abends | 1308 → 990 ms (−24 %) | 1085 → 578 ms (−47 %) | 421 → 328 ms (−22 %) |
| Silberstollen | 1608 → 1245 ms (−23 %) | 1472 → 728 ms (−51 %) | 634 → 530 ms (−16 %) |

| Kennzahl | vorher | nachher |
|---|---:|---:|
| Markt (Hoch): Drawcalls / Dreiecke inkl. Schatten | 340 / 967 k | 258 / 512 k |
| Wald (Hoch): Drawcalls / Dreiecke | 203 / 679 k | 178 / 288 k |
| Gebäude und Requisiten am Markt: Dreiecke Haupt- und Schattenpass | 489 k | 150 k (−69 %) |
| Gebäude und Requisiten am Markt: Vertices | 1,05 Mio. | 0,64 Mio. |
| Hauptmenü bereit nach dem Laden (Hoch) | 16,1 s | 11,0 s |
| Spielstart (Niedrig / Hoch) | 5,4 s / 10,7 s | 1,3 s / 8,4 s |
| JS-Heap am Markt (Hoch) | 127 MB | 117 MB |
| Grafikarbeit bei bildschirmfüllendem Fenster | jedes Bild | 5 Bilder/s |
| Hauptthread-CPU je Bild ohne GPU-Wartezeit (Markt / Taverne), Teilmessung Figuren & Simulation | 2,55 / 1,51 ms | 2,42 / 1,23 ms |

### Verschönerung: Kosten im Vergleich (10. November 2026)

Alter Stand (vor der Verschönerung, mit Treppen-Korrektur) und neuer Stand im **selben Messlauf abwechselnd**,
960×540, SwiftShader, Bildabstand im Median über 1–4 Läufe je Stand. Die Messung schwankt zwischen Läufen um
etwa ±10 %.

| Szene | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Hauptmenü | 659 → 656 ms (−1 %) | 518 → 492 ms (−5 %) | 278 → 268 ms (−4 %) |
| Markt, Mittag | 1911 → 1969 ms (+3 %) | 971 → 916 ms (−6 %) | 446 → 458 ms (+3 %) |
| Markt, gehend | 1935 → 1956 ms (+1 %) | 876 → 871 ms (−1 %) | 427 → 436 ms (+2 %) |
| Markt, Nacht mit Gewitter | 1943 → 2043 ms (+5 %) | 831 → 816 ms (−2 %) | 442 → 457 ms (+3 %) |
| Wolfsbau | 1119 → 1211 ms (+8 %) | 651 → 613 ms (−6 %) | 288 → 312 ms (+8 %) |
| Taverne abends | 802 → 1196 ms (**+49 %**) | 444 → 596 ms (**+34 %**) | 250 → 262 ms (+5 %) |
| Silberstollen | 1119 → 1211 ms (+8 %) | 652 → 645 ms (−1 %) | 418 → 421 ms (+1 %) |
| **Summe Spielszenen** | **+8,6 %** | **+0,7 %** | **+3,3 %** |

- **Drawcalls** bleiben gleich oder sinken (Markt Hoch 258 → 252). Dreiecke: Markt +2 %, Wald +20 %
  (vollere Baumkronen), Taverne +40 % (feine Figuren).
- **Taverne:** Hier stehen zehn Bewohner nah an der Kamera. Aufgeteilt mit einer Messsonde (Hoch): Figuren ohne
  Spielfigur kosten jetzt ≈ 280 ms statt ≈ 140 ms, die Raumausstattung ≈ +140 ms. Ohne Begrenzung waren es
  +64 % – deshalb gilt jetzt ein **Feinstufen-Budget** (`characterDetailMax`: Hoch höchstens zwei Bewohner
  gleichzeitig fein, Mittel und Niedrig keine; Spielfigur und Gesprächspartner zusätzlich), und die Feinstruktur
  der Oberflächen wird nur noch für fein dargestellte Figuren abgetastet.
- **Laden:** Hauptmenü bereit nach 14,9 → 16,3 s (Hoch), Spielstart 10,5 → 11,7 s. Ursache sind vor allem die
  neuen prozeduralen Texturen (feineres Rauschen, teils 512² statt 256²).
- **Speicher:** Eine feine Figur kostet etwa 1–2 MB zusätzlich; sie wird ab 35 m Abstand verworfen.
- **Aufbau einer feinen Figur:** 15–45 ms, höchstens eine je Bild; bei Annäherung kann das einen kurzen Ruckler
  geben, danach ist sie zwischengespeichert.
- SwiftShader überzeichnet Kosten je Bildpunkt und je Vertex stark. Auf echter Grafikhardware sind die zusätzlichen
  Dreiecke und Texturabtastungen deutlich billiger; gemessen werden konnte das hier nicht.

### Quick Wins nach der Verschönerung (10. November 2026)

Umgesetzt: FXAA statt 4× MSAA als Standard auf „Hoch“ (MSAA als Einstellung), Vorbau feiner Figuren über mehrere
Bilder, halbe Texturgröße auf Mittel/Niedrig, Augen-Glanzlichter nach Umgebungslicht, Wandschmuck/Lichtflecken nur
auf Hoch, vereinfachte Materialien für mittlere und ferne Figuren, wärmere Innenraum-Abstimmung mit Aufhelllicht
für Figuren. Messung wie oben (vorher = Stand nach der Verschönerung), Median aus 2 Läufen (Niedrig: 1):

| Szene | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Hauptmenü | 647 → 669 ms (+3 %) | 475 → 502 ms (+6 %) | 297 → 278 ms (−7 %) |
| Markt, Mittag | 2003 → 1203 ms (**−40 %**) | 935 → 954 ms (+2 %) | 479 → 484 ms (+1 %) |
| Markt, gehend | 1964 → 1106 ms (**−44 %**) | 885 → 871 ms (−2 %) | 451 → 447 ms (−1 %) |
| Markt, Nacht mit Gewitter | 1863 → 1058 ms (**−43 %**) | 912 → 887 ms (−3 %) | 460 → 455 ms (−1 %) |
| Wolfsbau | 1233 → 903 ms (**−27 %**) | 636 → 656 ms (+3 %) | 301 → 292 ms (−3 %) |
| Taverne abends | 1194 → 705 ms (**−41 %**) | 597 → 558 ms (−7 %) | 268 → 232 ms (−14 %) |
| Silberstollen | 1180 → 728 ms (**−38 %**) | 724 → 647 ms (−11 %) | 411 → 361 ms (−12 %) |
| **Summe Spielszenen** | **−39,6 %** | **−2,5 %** | **−4,1 %** |

- Drawcalls und Dreiecke bleiben gleich; die Ersparnis auf Hoch kommt fast ganz vom FXAA (Bildpaar Markt: Kanten
  kaum anders, Texturen minimal weicher).
- **Ladezeit:** Ein CPU-Profil mit lesbaren Namen zeigt, dass die Verschönerung beim Laden nur ≈ +0,6 s
  Hauptthread kostet (Natur +0,4 s, Texturen +0,2 s); die früher gemessenen +1,5 s bis zum Hauptmenü waren zum
  großen Teil Messschwankung. Die halbe Texturgröße spart Grafikspeicher, kaum Ladezeit. Spielstart Hoch:
  12,1/10,8 s → 7,1/8,3 s (die Spielfigur wird gleich fein gebaut statt zweimal).
- **Innenräume:** mittlere Helligkeit gegenüber dem Stand vor der Verschönerung wieder gleich oder etwas heller
  (Taverne abends 0,091 → 0,094, Wohnhaus 0,094 → 0,104), Wärme unverändert; der Rücken der Spielfigur im Gegenlicht
  ist deutlich heller (mittlerer Wert 15 → 29 von 255).

### Onboard-Grafik auf echter Hardware (10. November 2026)

**Vorgehen:** Der neue Leistungstest im Spiel (`src/engine/perf/benchmark.ts`) lief als privates Artefakt im
App-Browser auf einem Laptop mit **Intel Iris Graphics 5100** (Haswell GT3, 2013; Linux/Mesa, Chrome 152,
GPU-Zeitmessung verfügbar). Feste Zeichenfläche 1920×1080, sechs Szenen, je 6 s nach 2,5 s Aufwärmen, Stufe
„Mittel“ (Automatik). Die einbettende Seite startet den Test per Nachricht und erhält den Bericht zurück – keine
Bedienung im Spielfenster. Die Messungen schwanken auf dieser Maschine um etwa ±20 % (zwei Kerne, Hintergrundlast);
Zeichenaufrufe und Materialwechsel sind exakt.

**Befund des Ausgangsstands:** Die CPU war der Engpass, nicht die Grafikkarte. `renderer.render` kostete 12–21 ms
je Bild bei nur 84–228 Zeichenaufrufen. Eine Aufschlüsselung je Aufruf zeigte: Aufrufe mit **Materialwechsel**
kosten ≈ 0,1 ms (alle Uniforms neu), gleiche Materialien ≈ 0,03 ms. Auf der GPU-Seite kostete die
Nachbearbeitung 30–37 % (HDR-Ziel RGBA16F, Bandbreite), Natur 32 %, Schatten 12–19 %.

**Maßnahmen** (jeweils gemessen): Laterne und Lichtkugel im Licht-Pool (Shader-Programme 139 → 78), Kleinkram-
Sichtgrenze (Markt 222 → 170 Aufrufe), Matrizen ausgeblendeter Teile überspringen (`updateMatrixWorld` 15 % → 6 %
der Render-Zeit), Schattenkarte auf Mittel/Niedrig gedrosselt und gröber nachgeführt, R11G11B10F statt RGBA16F auf
Mittel, gemeinsame Materialien für Figuren (Taverne 68 → 41 Wechsel) und Kreaturen, **Bau-Atlas** (Markt 42 → 22
statische Chargen, 78 → 63 Wechsel), Pixelbudget je Stufe, Automatik mit Anhebung, dynamische Auflösung nach
GPU-Zeit (senkt nicht bei CPU-Last, steigt bei freier GPU, wachsende Sperre nach wirkungslosen Versuchen),
schnellere Abstandsberechnung beim Erzeugen der Welt.

| Szene (Mittel, 1080p fest) | vorher: Bilder/s · GPU · CPU | nachher: Bilder/s · GPU · CPU |
|---|---|---|
| Markt, Mittag | 30,8 · 19,4 · 24,3 ms | 31,7 · 18,2 · 12,1 ms |
| Markt, Rundblick | 30,6 · 20,6 · 18,2 ms | 30,4 · 19,8 · 11,0 ms |
| Markt, Nacht mit Gewitter | 29,8 · 22,5 · 17,9 ms | 31,1 · 19,2 · 12,2 ms |
| Wolfsbau | 38,5 · 14,0 · 18,3 ms | 37,7 · 12,8 · 12,4 ms |
| Taverne abends | 31,5 · 18,2 · 15,3 ms | 33,2 · 15,2 · 7,0 ms |
| Silberstollen | 24,8 · 19,2 · 28,4 ms | 30,7 · 14,1 · 14,2 ms |

- Kostenaufteilung nachher (GPU, Markt): halbe Auflösung −30 %, ohne Nachbearbeitung −9 % (vorher −30 %), ohne
  Schatten −17 %, ohne Natur −32 %, ein Punktlicht −12 %.
- Bei fester 1080p-Auflösung bleibt die Bildrate auf der 30er-Stufe der Bildwiederholung, weil die GPU-Zeit noch
  über 16,7 ms liegt.
- **Wie im Spiel** (Leistungstest mit `adaptive: true`, dynamische Auflösung an): Markt 46,5 (×0,58), Rundblick
  46,5 (×0,63), Nacht 48,1 (×0,5), Wolfsbau 50,0 (×0,6), Taverne 51,8 (×0,7), Silberstollen 30,7 Bilder/s (×0,8; dort
  bremst die CPU). Feste Auflösung zum Vergleich: erster Stand dieser Hardware (vor allen Änderungen) im Mittel
  24 Bilder/s, schlechteste Szene 20,3; nachher im Mittel 32,5. Ohne GPU-Zeitmessung blieb die Auflösung nach einer
  grafiklastigen Szene unten; jetzt steigt sie zurück, sobald die Grafikkarte Luft hat.
- „Niedrig“ (1536×864): 35–58 Bilder/s, GPU 7–13 ms.
- Laden bis zum Hauptmenü: 17,7 s → 14,3 s. Davon Bautexturen 2,5 s, Gebäude 4,1 s, Natur 1,9 s und Shader 0,9 s.
  Die Shader-Übersetzung ist kein Engpass mehr, die Welterzeugung auf der CPU schon.
- **Nachtrag (Pflichtmechaniken, Ladezeit):** Bautexturen und Atlas-Pixel im Web Worker (OffscreenCanvas,
  vorgespiegelte ImageBitmaps; Platzhalter-Texturen behalten ihre Identität, bis die Pixel da sind), Gebäude und
  Natur in Zeitscheiben (Ergebnis identisch: gleiche Drawcalls und Dreiecke im Cloud-Vergleich). Drei Messläufe
  (v12–v14): Hauptmenü nach **10,4 / 10,9 / 12,2 s** (vorher 11,9–14,3 s, Ausgangsstand 17,7 s); Abschnitt „Start“
  2,7 → 0,3–0,4 s, Fachwerk 4,5–5,3 s, Bäume 2,6–2,7 s (beide laufen jetzt parallel zum Worker auf zwei Kernen).
- **Bildratenbegrenzung gemessen** (adaptiv, Mittel, 1080p-Fläche):

  | Szene | ungebremst: Bilder/s · Auflösung | Bildrate 30: Bilder/s · Auflösung · P95 |
  |---|---|---|
  | Markt, Mittag | 43,1–45,2 · ×0,5–0,58 | 30,0 · ×1 · 45 ms |
  | Markt, Rundblick | 42,6–44,2 · ×0,5–0,63 | 29,9 · ×1 · 45 ms |
  | Markt, Nacht | 28,9–47,8 · ×0,5–0,58 | 29,9 · ×1 · 35 ms |
  | Wolfsbau | 32,4–45,7 · ×0,55–0,6 | 29,8 · ×1 · 42 ms |
  | Taverne abends | 43,7–55,6 · ×0,58–0,65 | 27,9 · ×1 · 52 ms |
  | Silberstollen | 31,4–34,6 · ×0,63–0,7 | 26,1 · ×1 · 53 ms |

  Ungebremst ist das Bild unschärfer und der Takt unruhig (an 60 Hz wechseln 16,7- und 33,3-ms-Bilder); mit 30 ist
  es auf vier von sechs Szenen gleichmäßig bei voller Auflösung. Die Schwelle für „Auto“ wurde danach von 42 auf
  48 Bilder/s angehoben. Die CPU-Zeit je Bild schwankt auf dieser Maschine zwischen Läufen stark (Silberstollen 12,5
  bis 23,8 ms; zwei Kerne, Hintergrundlast) – Silberstollen und Taverne bleiben CPU-gebunden.
- **„Auto“ im Einsatz** (v15, Netzteil angeschlossen): Die Begrenzung rastet während der ersten Szene auf 30 ein
  (Markt 37,9 Bilder/s im Mittel über die Szene), danach 29,6–29,9 Bilder/s in Markt und Taverne, während die
  Auflösung von ×0,56 auf ×0,76 steigt. In diesem Lauf lag die CPU-Grundlast der Maschine höher (CPU 20–29 ms je
  Bild); Wolfsbau 25,6, Silberstollen 27,4 Bilder/s. Silberstollen braucht nach dem Zusammenlegen der Spinnennetze
  (Tuch und Bodenfleck in einem Aufruf) 91 statt 95 Zeichenaufrufe.
- **Größenwechsel der dynamischen Auflösung** (jeder legt Zeichenfläche und Renderziele neu an): höchstens einer je
  Szene, kein „Pumpen“. Eine Anhebung bei freier GPU, die das Bild langsamer macht (gemeinsames Strombudget der
  Onboard-Grafik), wird jetzt zurückgenommen und ruht danach mit wachsender Sperre.
- Bildvergleich Bau-Atlas an/aus (`?atlas=0`), 960×540, alle Szenen: mittlere Abweichung ≤ 1,1/255 bei ruhenden
  Szenen. Abweichungen gibt es nur durch Figurenbewegung und Wetterzeitpunkt.

### Weitere Befunde

- **Pipeline:**
  - Auf Retina-Anzeigen sinkt „Hoch“ um 60–72 % (Pixelverhältnis 1,5 statt 2, MSAA aus).
  - „Mittel“ ist mit FXAA statt 2× MSAA bei 1080p um 51–57 % billiger.
  - Hoch tagsüber ist pixelgleich (mittlere Abweichung 0,0); geprüft mit Bildpaaren.
- **Detailstufen der Gebäude:** Bildvergleich mit und ohne Detailstufen, 960×540, Pixel mit mehr als 30/255
  Abweichung:

  | Ansicht | abweichende Pixel |
  |---|---:|
  | Markt tags | 92 |
  | Markt nachts | 4 |
  | Wald | 0 |
  | Menü-Überflug | ≈ 6000 (ferne Fensterrahmen) |

- **Verworfen:**
  - Gelände-LOD: Streifen an Felswänden, Ersparnis unter 15 k Dreiecken.
  - Volles Ausblenden ferner Punktlichter im Shader: in SwiftShader langsamer.
  - Statische Matrizen für die ganze Welt: kein messbarer Gewinn.
- **Erledigt (Quick Wins):** 4× MSAA war auf „Hoch“ der größte Kostenblock; Standard ist jetzt FXAA (≈ −40 %),
  MSAA bleibt als Einstellung.
- **Zusatzkosten der Lebendigkeit** (vor der Überarbeitung gemessen): Tierleben und Wetter 2–3 Drawcalls und
  ≈ 0,1–0,24 ms CPU; 17 aktive Kreaturen ≈ 0,8–1,4 ms CPU.

**Nicht durchgeführt:** eine Bildratenmessung auf echter Grafikhardware, weil die Testumgebung nur Software-WebGL
hat. SwiftShader zeigt die relative Entlastung, keine absoluten Bildraten.
