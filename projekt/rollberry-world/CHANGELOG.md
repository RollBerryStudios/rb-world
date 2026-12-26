# Versionsgeschichte – RollBerry World

Alle nennenswerten Änderungen, neueste zuerst. Zahlen und Messwerte stehen ausführlich in
[`docs/PRUEFBERICHT.md`](docs/PRUEFBERICHT.md).

## 3.5.0 – 26. Dezember 2026: Neue Oberfläche

Menüs, Gespräche, Anzeige und alle Fenster sind neu gebaut: weniger Elemente, größere Schrift, keine Rahmen, Holzleisten und
Zierschriften mehr. Welt, Figuren, Aufträge und Spielstände sind unverändert.

**Gestaltung**

- **Eine Linie für alles:** dunkler Schiefer, helle Schrift, ein heller Balken für das Ausgewählte. Gelb bleibt Zielen, Aufträgen
  und besonderen Antworten vorbehalten.
- **Neue Schrift „Bricolage Grotesque“** für die Bedienung; Gesprochenes und Lesetexte bleiben in „Alegreya“.

**Gespräche**

- Links Name und Text, rechts die Antworten, ohne Kasten auf einem dunklen Verlauf am unteren Rand.
- Statt vieler Symbole ein Wort: „Handel“ oder „Auftrag“ hinter der Antwort, Talent oder Volk davor. Gesperrte Antworten nennen
  darunter den Grund.

**Anzeige im Spiel**

- Links unten das Leben, Ausdauer und Wirkungen nur bei Bedarf, Gold nur kurz bei Änderung. Porträt, Name und Erfahrungsbalken sind
  aus der Anzeige verschwunden und stehen im Fenster „Held“, Uhrzeit und Ort in der Kopfzeile der Fenster. Die Zeile mit den Tasten
  entfällt; alle Tasten stehen unter „Steuerung“ (F1).
- Die Leiste zeigt nur noch, was sich benutzen lässt, keine gesperrten Plätze.
- Der verfolgte Auftrag steht mit Entfernung unter der Übersichtskarte.
- Der **Kompass ist ausgeschaltet**, auch bei bestehenden Einstellungen. Einschalten: Einstellungen → Anzeige.

**Fenster und Menüs**

- **Inventar, Held, Tagebuch und Karte** wechseln direkt untereinander, in der Kopfzeile oder mit I, C, J und M.
- Die eigene Figur steht freigestellt und größer im Inventar und im Fenster „Held“.
- **Handel** ist eine Liste mit den Reitern „Kaufen“ und „Verkaufen“ statt drei Spalten.
- **Heldenerschaffung** mit einer Reihe von Schritten und immer nur einem Hauptknopf; die Bühne passt farblich zur Oberfläche, die
  Figur ist größer im Bild.
- Hauptmenü, Pause, Spielstände, Einstellungen, Steuerung, Truhen, Schriftstücke und Stufenaufstieg folgen derselben Linie.
- **Pfeiltasten und Controller** bedienen jetzt auch Heldenerschaffung, Einstellungen und Spielstände; links und rechts verstellen
  Regler und Auswahllisten, der rechte Stick dreht die Figur in der Heldenerschaffung.
- Die Zeichen über Kreaturen („!“, „?“) passen zur neuen Gestaltung und werden aus der Nähe nicht mehr riesig.

**Behoben**

- **Controller:** In Menüs und Fenstern gingen kurze Tastendrücke verloren, weil das Spiel den Controller dort nur fünfmal je
  Sekunde abfragte.
- **Silberstollen:** Übersichtskarte, Karte und Entfernung zum Ziel gingen dort von der Mitte des Dorfs aus, jetzt vom Eingang des
  Stollens. In den Obergeschossen von Taverne und Rathaus war es ebenso.
- Lagen zwei Stapel desselben Gegenstands im Inventar, waren beide markiert.

## 3.4.0 – 26. Dezember 2026: Licht und Material

Metall, Holz und Stein sahen sich bisher zu ähnlich, weil nichts im Spiel seine Umgebung spiegelte. Diese Version ändert Licht und
Oberflächen und behebt drei Bildfehler. Modelle, Inhalt, Aufträge und Spielstände sind unverändert; alles entsteht weiterhin im
Browser, das Spiel bleibt eine Datei.

**Neue Stufe „Ultra“**

- Wählbar unter Einstellungen → Grafik, gedacht für eigenständige Grafikkarten. „Automatisch“ schaltet sie nie von selbst ein.
- **Feinere Schatten** rund um die Figur, zusätzlich zur bisherigen Schattenkarte.
- **Licht, das zurückkommt:** Wände, Böden und Möbel geben ihre Farbe an die Umgebung ab, Ecken werden dunkler.
- **Dunst mit Lichtbahnen** im Freien, am deutlichsten bei tiefer Sonne.
- **Ruhigere Kanten:** Jedes Bild wird mit den vorigen verrechnet. Regen und Funken bleiben davon ausgenommen.
- **Gespräche:** Das Gesichtslicht kommt von der Seite und wirft Schatten, dadurch bekommen Gesichter Form.
- **Nasses Pflaster** spiegelt die Laternen.

**Licht und Oberflächen („Hoch“ und „Ultra“)**

- **Spiegelung der Umgebung:** im Freien der Himmel samt Wolken, in Räumen der Raum selbst. Das betrifft Metall, Glas, poliertes
  Holz, Haut, Haar und Augen.
- **Feine Struktur auf Bauflächen:** Holzmaserung, Steinkorn, Putz, Gewebe und Metall haben eigene Karten für Relief und Glanz.
- **Kettenhemden** zeigen aus der Nähe Ringe (alle Stufen); vorher glänzten sie wie glattes Blech.

**Boden (alle Stufen)**

- **Neues Pflaster** aus einzelnen Steinen in Reihen. Am Rand stehen Steine einzeln im Gras; vorher verlief die Kante wie Nebel.
- Wiese, Erde und Wege sind auf „Hoch“ und „Ultra“ aus der Nähe schärfer. Kleine Blüten ersetzen die weißen Flecken der Wiese.

**Behoben**

- **Überstrahlte Gesichter** in Innenräumen, am deutlichsten bei Berthold und Aldric.
- **Helle Schlitze im Regal** hinter Berthold: Zwischen den Brettern schien die Wand durch.
- **Schwarze Runensteine** an der Alten Warte. Der Fehler trat nur in zwei älteren Chromium-Fassungen auf, nicht in Chrome 159, Edge
  159 und Firefox 153.
- **Kreuzmuster auf Haut und Putz** in den Schatten auf „Hoch“.
- **Goldener Krug:** ein weißer, flimmernder Streifen an der Tür zum Nebenraum, ein weißes Rechteck unter der Decke und Bierschaum,
  der leuchtete.
- Eine waagrechte Kante auf der goldenen Sonne im Tempel.
- Auf „Niedrig“ ein weißer Spalt über dem Regal hinter Berthold: Vereinfachte Balken waren etwas zu kurz.

**Kosten**

Grafikzeit je Bild in Millisekunden, 2560×1440, RTX 5060 Ti, 3.3.0 → 3.4.0 im selben Lauf:

| Szene | Niedrig | Mittel | Hoch | Ultra (neu) |
|---|---|---|---|---|
| Markt, Mittag | 1,7 → 1,6 | 2,9 → 3,0 | 4,3 → 4,2 | 4,9 |
| Markt, Rundblick | 1,4 → 1,4 | 2,7 → 2,8 | 3,9 → 4,0 | 4,4 |
| Markt, Nacht mit Gewitter | 1,4 → 1,4 | 2,7 → 2,7 | 3,7 → 3,6 | 4,6 |
| Wolfsbau | 0,6 → 0,6 | 1,5 → 1,6 | 2,9 → 3,1 | 3,9 |
| Taverne, abends | 0,7 → 0,7 | 1,4 → 1,4 | 2,0 → 2,0 | 2,9 |
| Silberstollen | 1,9 → 1,8 | 2,4 → 2,4 | 2,7 → 2,9 | 2,8 |

Für 60 Bilder/s stehen 16,7 ms zur Verfügung. „Niedrig“ und „Mittel“ kosten so viel wie vorher (Unterschiede bis 0,1 ms), „Hoch“ bis zu
0,2 ms mehr. Im Gespräch im Freien braucht „Ultra“ bis zu 7,1 ms. Schwächere Grafikkarten sind nicht gemessen.

## 3.3.0 – 26. Dezember 2026: Finger, Haare und Umhänge in Bewegung

Seit 3.2 waren alle Modelle neu, aber Finger, Haare und Umhänge blieben steif. Diese Version bringt sie in Bewegung.
Inhalt, Aufträge, Bedienung und Spielstände sind unverändert.

**Hände**

- **Jeder Finger bewegt sich für sich:** drei Glieder je Finger, zwei am Daumen. Vorher bewegten sich alle vier Finger einer
  Hand gemeinsam.
- **Hände greifen wirklich zu:** Die Finger schließen sich um Schwertgriff, Stab, Laterne oder Besenstiel, bis sie ihn
  berühren. Wie weit, ergibt sich aus der gemessenen Dicke des Gegenstands und der Handgröße des Volkes. Der Zeigefinger
  schließt zuerst, der kleine zuletzt.
- **Neue Haltungen:** entspannte Hand mit leichtem Eigenleben, lockere Faust beim Laufen, Zeigen, Ring aus Daumen und
  Zeigefinger beim Erklären, nachdenklich am Kinn, in die Hüfte gestemmt, flach auf dem Oberschenkel. Goblins und Skelette
  nutzen dieselben Hände.

**Umhänge**

- **Stoff statt Brett:** Umhänge wehen beim Laufen, schwingen beim Anhalten nach vorn, bauschen sich bei Drehungen und
  Hieben und kommen wieder zur Ruhe. Im Stehen haben sie genau die modellierte Form.
- Der Stoff gleitet an Rücken, Armen und Beinen entlang, statt sie durchzulassen. Bei Drachenblütigen und Tieflingen liegt
  er über dem Schwanz; im Liegen breitet er sich flach auf dem Boden aus.
- Auch Krummzahn und der Skeletthauptmann tragen bewegte Umhänge.

**Haare und Bärte**

- Lange Haare, Pferdeschwänze, Zöpfe, Haarknoten und lange Bärte schwingen bei Schritten, Drehungen und Kopfbewegungen mit.
  Kurze Haare und Bärte bleiben fest.

**Ebenfalls behoben**

- **Kapuzen:** Das Kinn stach unten durch den Stoff, die Kapuze war oben flach und offen, und Hörner von Tieflingen ragten
  durch die Seite. Jetzt ist sie rund geschlossen und bedeckt beides. Der Waldläufer beginnt mit so einer Kapuze.

**Wind**

- Umhänge und Haare spüren im Freien denselben Wind wie Bäume und Gras. In Räumen und unter Tage ist es still.

**Kosten** (Software-Rendering, dieselben Szenen, 3.2.0 gegen 3.3.0; Einzelheiten im Prüfbericht)

| Bildzeit gegen 3.2.0 | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Dorf | ±0 bis +2 % | −2 bis +2 % | −1 bis +1 % |
| Wald an der Alten Warte | +2 % | +1 % | −1 % |
| Innenräume | −1 bis +4 % | −2 bis +1 % | −1 bis +2 % |
| Gruft und Stollen | ±0 bis +4 % | −2 bis ±0 % | −1 bis +2 % |

Die Unterschiede liegen im Bereich der Messschwankung. Bewegt wird nur, was nah genug ist, um es zu sehen; je Figur mit Umhang und
langem Haar rechnet die Simulation rund 0,06 ms. Startzeit und Dreieckszahl sind praktisch gleich geblieben.

## 3.2.0 – 26. Dezember 2026: Räume, Hände, Requisiten und Gegenstände

Nach 3.0 (Figuren, Landschaft) und 3.1 (Monster, Gebäude außen) stammte alles Übrige noch aus der Fassung 2.x. Diese
Version erneuert den Rest. Inhalt, Aufträge, Bedienung und Spielstände sind unverändert, ebenso Hindernisse, Lichter und
Wege.

**Innenräume**

- **Licht:** Die Räume sind heller und folgen der Tageszeit. Vorher kippte Holz ins Dunkelrote und Möbel verschwanden
  im Schatten; jetzt behalten Holz, Stoff und Stein ihre Farbe, und ein weiches Führungslicht zeichnet die Kanten.
- **Möbel** bestehen aus Brettern, gedrechselten Beinen, Füllungen und Beschlägen. Kamine und Esse sind Stein für
  Stein gemauert. Dazu gefaltete Vorhänge, gemusterte Teppiche, Geschirr, Bücher, Kräuterbündel und Speisen.
- **Wände und Böden** haben gewölbte Putzfelder zwischen den Balken, Mauerwerk mit Relief und Schatten unter den Möbeln.

**Figuren**

- **Hände** sind eine geschlossene Form mit Knöcheln, Gelenkfalten, Daumenballen und Nägeln.
- **Waffen, Schilde, Laterne und Fackel** sind neu geschmiedet: Klingen mit Schliff und Hohlkehle, Lederwicklungen, das
  Wappenschild mit erhabener Eiche.

**Draußen, Gruft und Stollen**

- **Requisiten:** Marktstände mit durchhängender Markise und ausgeformter Ware, Brunnen, Wagen, Boot, Zelte, Wäsche,
  Vogelscheuche, Heu, Holzstapel, Zäune, Trockenmauern und Grabsteine. Obstbäume und Dorflinde haben Wurzeln und Borke.
- **Gruft, Alte Warte, Silberstollen und Goblinlager:** Steinsärge, Säulen, behauene Blöcke, Fels mit Bruchflächen,
  Grubenholz, Loren, Ketten, Kisten und Beute neu geformt.

**Gegenstände**

- **Jeder Gegenstand hat ein eigenes Modell:** Kleidung, Schuhe, Schmuck, Tränke, Speisen, Fische, Pflanzen,
  Schriftstücke, Werkstoffe und Werkzeuge.
- **75 neue Symbole** in Inventar und Handel; vorher teilten sich viele Gegenstände ein fremdes Bild. Alle Symbole haben
  plastischeres Licht.

**Ebenfalls behoben**

- Zog eine Wand die Kamera heran, löste sich die Spielfigur in grobes Rauschen auf. Sie wird jetzt gleichmäßig
  durchscheinend.
- Quer durch jeden Dielenboden lief eine sichtbare Naht.
- Die Zielmarke über Gegenständen war eine flache Raute und stand nah an der Kamera riesig im Bild; jetzt ist sie ein
  kleiner geschliffener Bernstein.
- Die Handaxt zeigte kein Blatt, der Speer hatte vertauschte Farben, der Unterarm steckte im Rundschild, der Riemen der
  Laute verschwand im Hemd.
- Der Eschenfuchs und die Münze der Gefährten sahen anders aus als beschrieben.

**Leistung**

- Kleine Teile haben einfache Zweitformen: „Niedrig“ zeichnet sie auch in der Nähe, „Mittel“ ab 9 m, „Hoch“ ab 26 m; Schatten
  nutzen immer die grobe Form. Im Wald braucht „Niedrig“ damit rund ein Viertel weniger als der erste Stand dieser Version.
- Der Aufbau der Welt beim Start rechnet 20 bis 33 % schneller, mit genau demselben Ergebnis.

**Kosten** (Software-Rendering, dieselben Szenen, 3.1.0 gegen 3.2.0; Einzelheiten im Prüfbericht)

| Bildzeit gegen 3.1.0 | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Dorf | +1 bis +7 % | +7 bis +11 % | +10 bis +16 % |
| Wald an der Alten Warte | +19 % | +34 % | +35 % |
| Innenräume | −6 bis +24 % | −7 bis +35 % | +25 bis +45 % |
| Gruft und Stollen | +7 bis +36 % | +7 bis +31 % | +23 bis +49 % |

Der Start bis zum Menü dauert 2,0 bis 2,3 s länger, ein neues Spiel beginnt gleich schnell. Prozentual trifft es „Niedrig“ am
stärksten, weil die neuen Teile dort auf ein kleines Bild kommen; insgesamt braucht „Niedrig“ weiter rund die Hälfte von „Mittel“
oder weniger.

## 3.1.0 – 25. Dezember 2026: Monster und Gebäude

3.0 hat Figuren, Tiere und Landschaft neu gebaut; Monster und Gebäude stammten noch aus der Fassung 2.x und fielen
daneben ab. Diese Version bringt beide auf denselben Stand. Inhalt, Aufträge, Bedienung und Spielstände sind
unverändert, ebenso Lage, Türen, Hindernisse und Lichter der Gebäude.

**Monster**

- **Wolf, Schreckenswolf, Worg und Ratte** haben einen durchgehenden Körper mit Fell statt aneinandergesetzter Teile
  und neue Köpfe mit Schnauze, Lefzen und Ohrmuscheln.
- **Goblins** haben modellierte Köpfe mit Lidern, Zähnen und großen Ohren, Krallenhände und -füße; Gugel, Fell und
  Schulterstück sitzen am Körper, der Anführer trägt eine Krone.
- **Skelette** haben einen geformten Schädel mit Kiefer, eine echte Wirbelsäule, Becken, Röhrenknochen und geneigte
  Rippen mit Knorpel. Dazu Spangenhelm und Kettenfetzen; Hauptmann Varn trägt Wappenrock, Schienen und Rosshaarkamm.
- **Spinnen** haben ein Kopfbruststück mit Hüftgliedern, einen gezeichneten, behaarten Hinterleib, gegliederte Beine
  und Kieferklauen.
- **Halblinge** laufen auf geformten Füßen mit Haar auf dem Spann.

**Gebäude**

- **Nah- und Fernform:** Aus der Nähe ersetzt ein ausgearbeitetes Modell den einfachen Baukörper; in der Ferne bleibt
  dieser stehen und wirft auch weiterhin den Schatten.
- **Wände haben Tiefe.** Fenster und Türen sitzen in Laibungen, Bruchstein und Quader sind einzeln gemauert (neue
  Steintextur), Balken sind behauen und leicht krumm, Balkenköpfe tragen das vorkragende Obergeschoss.
- **Dächer sind gedeckt.** Ziegel und Schiefer liegen in Reihen mit eigener Kante, der First ist leicht durchgehangen;
  Reetdächer haben Dicke, einen gerundeten Rand, Unterseite und First mit Haltehölzern.
- **Tempel** mit gestuftem Portal, Maßwerkfenstern, Strebepfeilern, Kragsteinen und Glockenstube; **Wachturm** mit
  geböschtem Mauerwerk, Schießscharten und Fachwerkkrone; Speicher, Stall, Schmiede-Esse, Dachreiter und Balkon neu.
- **Blumenkästen** tragen einzelne Blüten und hängendes Laub, an sieben Häusern wächst **Efeu**, Schornsteine haben
  Tonköpfe und Ruß.

**Ebenfalls behoben**

- **Auf „Niedrig“ schien seit 3.0.0 die Seite durch das Bild:** Mitten im Gelände stand blass „RollBerry World wird
  geladen …“. Die Zeichenfläche ist jetzt undurchsichtig, die Startanzeige verschwindet nach dem Laden.
- Bei nackten Füßen (Goblins, Halblinge) saß die große Zehe auf der Außenseite.
- Die Tür des Wachturms steckte in der Böschung der Mauer; jetzt sitzt sie davor.
- Der Wappenrock des Hauptmanns hing frei in der Luft.
- Durch die Fugen der Fensterläden blitzte die helle Wand.

**Kosten** (Software-Rendering, dieselben Szenen, 3.0.0 gegen 3.1.0; Einzelheiten im Prüfbericht)

| | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Markt, Mittag | 423 → 488 ms | 306 → 350 ms | 140 → 144 ms |
| vor dem Laden | 385 → 437 ms | 276 → 319 ms | 122 → 142 ms |
| Tempelwiese | 394 → 426 ms | 257 → 281 ms | 104 → 122 ms |
| Alte Warte im Wald | 600 → 594 ms | 333 → 329 ms | 117 → 118 ms |
| Taverne, abends | 268 → 274 ms | 221 → 224 ms | 113 → 112 ms |
| Programmstart bis Hauptmenü | 6,7 → 6,9 s | 6,5 → 6,6 s | 6,5 → 7,2 s |

Im Dorf kostet ein Bild also 3 bis 17 % mehr, im Wald und in der Taverne gleich viel; Unterschiede von 1 bis 2 % liegen im
Messrauschen. Zeichenaufrufe je Bild bleiben gleich. Auf echter Hardware ist 3.1.0 nicht gemessen.

## 3.0.0 – 25. Dezember 2026: Neue Gestalt

Die Aufwertungen bis 2.24 haben Inhalt, Gespräche und Bedienung vorangebracht; die Modelle selbst waren dahinter
zurückgeblieben: Köpfe wie Kugeln, Haare aus Platten, Bäume aus Ballen, Berge aus Zacken, Tiere aus Kapseln. Diese
Version baut das sichtbar Schwache neu. Inhalt, Aufträge, Bedienung und Spielstände sind unverändert. Alles entsteht
weiterhin im Browser, ohne externe Dateien; das Spiel bleibt eine einzige HTML-Datei.

**Figuren**

- **Köpfe sind modelliert statt zusammengesetzt.** Stirn, Brauenbogen, Nasenrücken, Nasenflügel, Lippen, Jochbein,
  Kiefer und Kinn sind eine durchgehende Form aus einem Abstandsfeld, je Volk, Körperbau und Gesichtsvorlage
  verschieden. Orks und Zwerge haben breite Kiefer, Elfen schmale. Augen sind kleiner und liegen unter Lidern – kein
  Puppenblick mehr. Ohren sitzen am Schädel. Beim Sprechen öffnet sich der Mund bis in die Winkel.
- **Bemalung, Narben und Sommersprossen** liegen passgenau auf der neuen Gesichtsform. Die Blattranken der Waldelfen
  winden sich von der Schläfe um das Auge auf den Wangenknochen, der Augenbalken der Orks läuft über Nase und Lider.
- **Haare und Bärte bestehen aus Strähnen.** Alle Frisuren und Bärte sind neu: Strähnen wachsen aus der Kopfhaut,
  fallen über Stirn, Schläfen und Schultern und glänzen entlang der Faser. Lange Bärte liegen auf der Brust, statt
  hindurchzustechen.
- **Kleidung fällt in Falten.** Schultern sind rund und gehen in den Arm über; Ärmel, Tuniken und Roben haben
  Faltenwurf, Säume und gestickte Borten. Schürzen liegen über dem Hemd. Umhang und Gugel liegen auf den Schultern
  und gehen mit dem Arm mit – der Ärmel sticht beim Gestikulieren nicht mehr durch den Kragen.

**Tiere**

- Pferde, Schafe, Hühner und die Füchsin Fyra sind neu geformt (eine Haut über einem Skelett statt aneinandergesetzter
  Kapseln), mit Fell, Mähne, Schritt, Kopfbewegung und Grasen bis zum Boden.

**Landschaft**

- **Bäume und Büsche tragen Laub.** Eichen, Birken, Tannen, Büsche und Hecken bestehen aus Zweigen mit Blättern.
  Wiesen sind dichter, Weizen hat Ähren.
- **Berge** sind ein durchgerechnetes, vom Wasser gekerbtes Gebirge mit Fels, Matten und Schnee, das in der
  Luftperspektive zurücktritt. Wolken und Himmel sind neu, das Licht je Tageszeit abgestimmt.
- **Felsen, Hinkelsteine und Runensteine** sind rund verwittert, mit Körnung, Rissen und Moos auf den Oberseiten.

**Gespräche und Oberfläche**

- **Behoben: Das Bild war in jedem Gespräch rund 1,8-fach in die Breite gezogen.** Der Ausschnitt der
  Gesprächskamera überschrieb das Seitenverhältnis. Deshalb wirkten Gesichter im Gespräch breiter als im Spiel.
- Die Gesprächskamera weicht jetzt auch Pferden und Schafen aus.
- Die Völkerwahl zeigt Gesichter statt Anfangsbuchstaben.

**Ebenfalls behoben**

- Flimmernde Flächen am Torbogen der Alten Warte (zwei Mauern in genau derselben Ebene).
- Ungültige Bildpunkte in Normalen und Relief, die als schwarze oder grelle Punkte aufblitzen konnten.

**Kosten** (Software-Rendering, dieselben Szenen, 2.24.0 gegen 3.0.0; Einzelheiten im Prüfbericht)

| | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Markt | 354 → 428 ms | 280 → 316 ms | 128 → 148 ms |
| Koppel | 275 → 418 ms | 188 → 257 ms | 78 → 111 ms |
| Wald (Alte Warte) | 293 → 640 ms | 219 → 332 ms | 99 → 123 ms |
| Taverne abends | 234 → 278 ms | 204 → 230 ms | 113 → 118 ms |
| Programmstart bis Hauptmenü | 5,1 → 6,9 s | 4,9 → 7,5 s | 5,5 → 8,2 s |

Die neue Gestalt kostet also Leistung, am meisten im Wald auf „Hoch“ (dort entfallen rund 40 % auf den Schattenwurf).
Zeichenaufrufe je Bild bleiben gleich (höchstens zwölf mehr). Die absoluten Zahlen stammen von einem Rechner ohne
Grafikkarte; auf echter Hardware ist 3.0.0 nicht gemessen.

## 2.24.0 – 13. November 2026: Strenge globale Nachprüfung

Nach den Mängeln in den Gesprächen der Gefährten (2.23) wurde alles Übrige nach denselben Maßstäben geprüft: die
Tagespläne aller 31 Figuren, Begrüßungen und Antworten aller älteren Gespräche, alle Zurufe, Orts- und Zeitangaben
in Tagebuch und Hinweisen, Anreden und Bezeichnungen, die Typografie aller Texte und die Fenster der Oberfläche.
Die Befunde stehen einzeln in `docs/PRUEFBERICHT.md`; die Regeln, die sie künftig verhindern, sind Tests.

- **Tagespläne rechnen mit den Wegen.** Die Uhr läuft sechzigmal so schnell wie die Beine – ein Gang quer durchs
  Dorf dauert eine Spielstunde. Wendel kam mittags nie zu Hause an (er isst jetzt auf einem Klotz vor der Mühle),
  Brakka stand acht Minuten an der Koppel, Thorgrim saß sechzehn Minuten beim Mittagsbier (er bleibt jetzt am
  Amboss), Mirella lief täglich fünf Stunden zur Mondlichtung und zurück, obwohl sich laut ihrem eigenen Auftrag
  niemand mehr dorthin traut (sie arbeitet nachmittags im Kräutergarten). Hilde, Tibba und Pelaios brechen früher
  auf und stehen jetzt zu den Zeiten auf dem Markt, die Tagebuch und Hinweise nennen.
- **Jede Figur hat ihren eigenen Platz.** Rosa stand beim Einkaufen in Tilda; sie steht jetzt vor dem Gemüsestand.
  Hilde verkauft am Tuchstand (vorher stand sie ohne Ware am Rand), Milo feilscht davor. Brakk sitzt auf der
  Rundbank der Linde, Till abends auf der Bank am Markt – vorher hieß es nur so. Wer eine Runde dreht (Aldric,
  Rhogar, Brakk, Till, Pip, Alma, Milo), weicht besetzten Punkten aus und bleibt erst am Ziel stehen; Rhogars
  Nachtstreife wechselte bisher mitten auf dem Weg das Ziel und kam nirgends an.
- **Begrüßungen aller Bewohner hängen am Ort, nicht an der Uhr.** 48 Begrüßungen bei 22 Figuren setzten einen Ort oder
  eine Tätigkeit voraus und wurden nach Stunde gewählt: Wer Thorgrim auf der Straße ansprach, sollte sich setzen;
  Hilde bat auf der Landstraße, nicht auf die Kettfäden zu treten. Jede Figur hat jetzt Begrüßungen je Aufenthaltsort
  und eine neutrale für unterwegs. Auch das erste Gespräch richtet sich nach dem Ort (Mirella im Garten, Elinor auf
  dem Friedhof, Jasper im Krug).
- **Antworten unterstellen nichts mehr.** „Du siehst besorgt aus“ zu einem gut gelaunten Wirt, „Du wirkst bedrückt“,
  „Du hältst dir ständig den Rücken“, „… und diesmal will ich Antworten“ beim ersten Treffen: Solche Antworten sind
  jetzt Fragen („Wie laufen die Geschäfte im Krug?“), auf die die Figur von sich aus erzählt. Antworten, die Wissen
  voraussetzen (Vex’ Silbermünzen, ihr Tagebuch, Idas Vater, der überfällige Met), erscheinen erst, wenn davon die
  Rede war.
- **Was einen Ort braucht, geschieht dort.** Thorgrim schmiedet den Radbeschlag am Amboss – im Krug sagt er, wohin
  man kommen soll. Rosa kocht und lässt kosten am Herd, nicht auf dem Markt. Oswins Maschine „da hinten“ und Wendels
  alter Mühlstein gibt es nur im Laden und an der Mühle.
- **Auch nach der Begrüßung.** Dieselbe Prüfung für alle tieferen Gesprächsknoten, die ohne Ortsbedingung
  erreichbar sind (573 Texte, 71 Regieanweisungen einzeln gelesen): Aldric bat auf dem Markt „Setz dich“ und zeigte
  unterwegs auf den Rand der Chronik – sie liegt im Rathaus, und nur dort schlägt er sie auf; sonst sagt er, wann
  man kommen soll. Milo hielt an der Brücke einen Bernstein „gegen das Feuer“, Alma rief in ihrer Hütte den Leithammel
  heran, Pelaios legte auf dem Markt „das Seil über die Knie“, Yaevis drückte den Daumen „neben dem Feuer“ in den
  Boden, Allanon „hörte auf zu arbeiten“. Diese Stellen haben jetzt eine Fassung für den Ort und eine für überall.
- **Zurufe passen zum Ort.** Neue Filter für Ort, Stunde und Unterwegssein. Alma ruft „Hadmar! Nicht dorthin!“ nur
  noch auf der Weide (vorher auch am Herd), Hilde preist ihr Tuch am Stand und klagt unterwegs über den Weg, Jasper
  zeigt die Kreise auf dem Wasser nur am Steg. Ruprecht warnte vor heißem Boden an einem Meiler, der kalt ist, bis
  man ihn anzündet. Dazu 23 neue Zurufe für Orte, an denen Figuren bisher nur einen Satz hatten.
- **Anrede und Bezeichnungen passen zur Figur.** Eine Zwergin ist für Thorgrim keine „Landsmann“ mehr, für
  Berthold keine „Fremder“: 33 Stellen haben zwei Formen. Neben dem Namen steht „Hexenmeisterin · Gnomin“ statt
  „Hexenmeisterin · Gnom“, auf dem Heldenbogen „Zwergin · Kämpferin“.
- **Widersprüche behoben.** Aldric begrüßte einen mit „ich schlafe wie ein Säugling“, während die Hauptgeschichte
  damit beginnt, dass er nicht schläft. Die Chronik ließ die Spielfigur „über die Straße von Hohenstein“ kommen –
  sie kommt über die Weststraße, die Straße nach Hohenstein ist verschüttet. Thorwall war „mittags bei Thorgrim“,
  der dann im Krug saß. Till saß laut Text am Brunnen und klagte zugleich, er dürfe nicht allein zum Brunnen.
- **Oberfläche: nichts wird mehr abgeschnitten.** Die Einblendung zu einem Auftrag zeigte den Tagebucheintrag nur
  bis zum 217. Zeichen und höchstens drei Zeilen – beim allerersten Auftrag fehlte dadurch genau der Satz, der
  Tagebuch (J) und Karte (M) erklärt. Jetzt stehen dort ganze Sätze, und die Einblendung bleibt so lange, wie man
  zum Lesen braucht. Auf den Klassenkarten der Heldenerstellung stehen Spielweise und Talente vollständig (vorher
  „… und wer dir zu nahe komm…“). Lange Namen passen im HUD in zwei Zeilen, statt „MAXIMILIANE VON H…“ ohne Klasse.
  Im Handel bricht die Begründung „… kauft so etwas nicht an“ um, statt mitten im Wort zu enden.
- **Kleine Fenster.** Bei 960×540 war der Handel nicht benutzbar: Das Detailfeld stand über den Listen und schob sie
  aus dem Fenster, „Kaufen“ war nicht zu erreichen (ein Prozentwert in einer Zeile mit Höhe „auto“). Der Handel
  bleibt jetzt bis 861 px Breite dreispaltig; in niedrigen Fenstern ist das Detailfeld knapper, der Knopf bleibt
  sichtbar. Nimmt ein Händler etwas gar nicht, stehen statt Menge und Erlös nur der Grund und der gesperrte Knopf
  da. Ein Name mit 24 Zeichen steht im HUD schmaler Fenster in zwei Zeilen (vorher „MAXIMILIANE VON H…“). In der
  Heldenerstellung sind Kopf und Fuß in niedrigen Fenstern kleiner – die Auswahl dazwischen zeigte bei 960×540 nur
  das Namensfeld und eine angeschnittene Zeile. Auf den Volkskarten stehen „Drachengeborener“ und der Volksvorteil
  bei 1024×600 vollständig (vorher „Furchteinflößend · +1 K…“). Bild: `docs/bilder/oberflaeche_224.jpg`.
- **Unterwegs angesprochen:** Wer im Gehen angesprochen wird, bleibt stehen und dreht sich zur Spielfigur. Seit
  2.23 drehten sich Gehende nicht mehr um – das Gespräch zeigte ihren Hinterkopf.
- Zwei kürzere Wege (um die Ecke des Stalls zur Koppel, von der Schmiede in den Schmiedehof) statt Umwegen durchs
  halbe Dorf.
- **Ein ganzer Tag als Test.** Die Bewohner laufen im Test zwei Spieltage mit der echten Bewegungslogik, ohne Bild
  (`tests/tageslauf_sim.test.ts`): Jede Figur kommt an jedem Ort ihres Plans an, keine zwei stehen ineinander, die
  sieben sitzen von 19:30 bis 21:30 Uhr am Feuer, Yaevis erreicht nachts das Mundloch. Bisher war das nur
  ausgerechnet oder per Zeitsprung angesehen.
- 39 neue Tests in vier neuen und einer erweiterten Datei: Tagespläne aller Figuren gegen das Wegenetz
  (`tests/tagesplaene.test.ts`), der simulierte Tag, Zurufe (`tests/zurufe.test.ts`), Einblendungen in ganzen Sätzen
  (`tests/oberflaeche_text.test.ts`), fünf weitere Gesprächsregeln für alle Bewohner (R11–R15), Aldrics Chronik je
  nach Ort und die Formen der Anrede (`tests/dialog_quality.test.ts`).

**Nachtrag zum Gesamtpaket (13. November 2026, nur Dokumentation – Quelltext, Tests und Build sind unverändert):**

- `docs/UEBERGABE.md` beschreibt jetzt den Stand 2.24.0 (vorher 2.1.0 mit Nachträgen): Umfang in Zahlen aus den
  Daten gezählt, Abnahmeschritte und Prüfstand mit den heutigen Werten, Offenes und nächste Schritte neu.
- `README.md`: „31 Bewohner und Durchreisende“ statt „sechzehn Bewohner“; die Auftragstabelle nennt jetzt alle 29
  Einträge (sechs fehlten: Kalter Meiler, Kohle für die Esse, Die schweigenden Steine, Was Hadmar versprach, Salz
  für das Tal, Antwort aus dem Archiv); Beispiele für die Spielstandanzeige mit der heutigen Zahl („Aufträge 3/28“).
- `docs/FAHRPLAN.md`: 2.24 unter „Erledigt“; die Liste „Offen“ führte den Controller und die Kopfform noch als
  offen – berichtigt, dazu die offenen Punkte aus 2.22 und 2.24 aufgenommen.
- `docs/PRUEFBERICHT.md`: Kopf nennt den heutigen Stand und den Aufbau des Berichts; `docs/ABNAHME.md` führt das
  Gesamtpaket im Lieferumfang.

## 2.23.0 – 12. November 2026: Strenge Prüfung der Gespräche

Anlass war eine berechtigte Beanstandung: Die Gespräche der Gefährten waren verwirrend, setzten im ersten Satz
Handlungen der Spielfigur voraus, und Allanons Name stand erst im Gespräch. Diese Version behebt die Ursachen und
schreibt die Regeln als Tests fest.

- **Der Name steht vor dem Gespräch.** Die Aufforderung lautet bei allen Figuren „Mit Allanon sprechen“ (darunter
  Beruf und Volk) – vorher stand bei Unbekannten nur „Ansprechen · Mensch · Druide“.
- **Nichts wird mehr vorausgesetzt.** Alle sieben ersten Begegnungen sind neu geschrieben: Die Figur zeigt ihre
  erste Reaktion an sich selbst, nennt ihren Namen und sagt, wer sie ist. Gestrichen sind Sätze wie „fass mal mit an
  … danke“ (Allanon), „Du bist über die Wiese gekommen“ (Yaevis), „Du kommst gerade vom Markt“ (Tibba), „Du stehst
  mir im Licht – danke“ (Pelaios), „Bist du das? … Nein.“ (Thorwall). Wo eine Figur wirklich etwas wissen will,
  antwortet jetzt die Spielfigur: Thorwall fragt nach dem Fundort des Erzes, Tibba nach dem Flüstern an der Warte,
  Pelaios, wer das Seil oben hält.
- **Begrüßungen hängen am Ort, nicht an der Uhr.** Thorwall redet nur im Tempel vom Morgenlicht und nur in der
  Schmiede von der Zange, Allanon bindet nur unter der Linde den Ast hoch. Neue Bedingung `npcAt`.
- **Szenen mit mehreren: Wer spricht, steht auf dem Schild und ist da.** Im Rat am Feuer und bei den Wachen hat
  jede Figur ihren eigenen Schritt; Namensschild, Stimme, Lippen und Kamera wechseln zum Sprecher (vorher stand
  „MILO (…):“ unter Thorwalls Namen). Die Szenen und der Platz am Feuer beginnen nur, wenn alle sieben wirklich bei
  Thorwall sitzen (neue Bedingung `withNpcs`); sonst vertröstet er auf das Feuer.
- **Fehler in den Tagesläufen behoben:** Die Wege durchs Tal dauern bis zu zweieinhalb Spielstunden. Pelaios kam
  deshalb erst gegen halb elf ans Feuer, Tibba und Allanon nach acht – „alle sieben am Feuer“ gab es nie. Jetzt
  sitzen alle von etwa 19:30 bis 21:30 Uhr dort (per Test gegen das Wegenetz gesichert). Yaevis’ Nachtwache am
  Mundloch erreichte ihr Ziel nicht vor Mitternacht und brach dann ab; sie bleibt jetzt bis fünf Uhr.
- **Darstellung:** Regieanweisungen in Klammern stehen kursiv und gedämpft, Rede und Handlung sind auf einen Blick
  zu trennen. Das Textfeld fasst sechs Zeilen; kein Text ist länger. Die Stimmungsanzeige „betrübt“ erschien bei
  jedem Satz mit dem Wort „allein“ – behoben.
- **Antworten setzen kein Wissen voraus:** Aufträge beginnen dort, wo die Figur davon erzählt (Tibba, Lionora,
  Thorwall). In den älteren Gesprächen nennen 13 Antworten erst dann eine Person, wenn man sie kennt („Du und
  Berthold – was ist da los?“); Oswins „Du wirkst heute so still“ passte nicht zum ersten Besuch.
- 15 neue Tests: zehn Gesprächsregeln über alle Gespräche (`tests/dialog_quality.test.ts`), Abend am Feuer und
  Nachtwache gegen die wirklichen Wegzeiten (`tests/feuerrunde.test.ts`).

## 2.22.0 – 12. November 2026: Was der Rat beschloss

- **Drei Folgeaufträge aus dem Rat am Feuer** – jede Abmachung des Rats wird zu einem eigenen Auftrag:
  - **„Wo die Luft zieht“** (Milo, mit Pelaios): den Wetterschacht des Silberstollens am Nordhang finden (Fackel,
    Naturkunde oder Spürsinn), von Pelaios das Knotenseil holen und es am Eichenpflock festmachen. Danach ist der
    Schacht ein **zweiter Zugang zum Stollen**: Am Seil geht es hinunter in die Vorkammer vor der Schatzkammer und
    wieder hinauf – an Gittertor und Felsbrocken vorbei.
  - **„Wer vor uns da war“** (Yaevis, mit Aldric): drei Spuren am Mundloch lesen – kleine nackte Füße am Gleis,
    dieselben mit Last an der Halde, genagelte Stiefel mit Stock am Pfad. Die dritte führt ins Rathaus: Der
    Vorsteher horcht jede Nacht am Stollentor. Er gibt den Gefährten den Hang frei.
  - **„Das Jahr dazwischen“** (Lionora, mit Thorwall und Tibba): was zwischen der Sternennacht (Jahr 97) und dem
    Schließen des Stollens (Jahr 98) geschah. Drei Quellen: die Schichtkerben der Zwerge in der Vorkammer (Thorwall
    liest die Runenzeile), das Ratsbuch im Archiv des Rathauses (neuer Lesetext) und Tibbas Satz – den sie erst
    sagt, wenn man selbst dort unten gestanden hat.
- **Fünfter Weg der Hauptgeschichte: die Wache der Sieben.** Sind die drei Folgeaufträge erledigt und das
  Sternenherz gefunden, verteilt Thorwall am Feuer die Nächte: Allanon zuerst, dann Pelaios, Milo, Yaevis, Lionora,
  Tibba, Thorwall – die achte gehört der Spielfigur. Am Sternenherz gibt es dafür den neuen Weg „Wache“; nichts
  wird vermauert, verkauft oder vorgetäuscht. Eigener Bericht bei Aldric, eigener Schluss in der Chronik
  („Sieben Wachen und eine“), eigene Zurufe danach. Die vier bisherigen Wege bleiben, und wer mehrere vorbereitet
  hat, entscheidet weiterhin am Sternenherz selbst.
- **Die Geschichte verändert den Tageslauf.** Tagespläne können jetzt an Bedingungen hängen: Nach „Wer vor uns da
  war“ steht Yaevis nachts dort am Pfad, wo Aldric stand; ist die Wache abgemacht, wartet Allanon tagsüber am
  Mundloch, bis man hinuntergeht.
- Neu in der Welt: Wetterschacht mit Rahmen, Bohlen und Eichenpflock am Nordhang (eigene kleine Lichtung),
  Lichtsäule und Knotenseil in der Vorkammer, Kerbenplatte der Sippe Silberader, drei eigene Fußspur-Modelle
  (nackte Füße, Füße mit Last, Stiefel mit Stockloch), Gegenstand „Pelaios’ Knotenseil“, Ratsbuch der Jahre 97/98.
- Technik: Übergänge können Kletterstellen sein (eigene Beschriftung je Seite, auf beiden Seiten erst vorhanden,
  wenn das Seil hängt); Weltobjekte können ihren Zustand an ein Flag binden.
- Kleinigkeit: In der Chronik stand bei Lionoras Frage „vierhundert Jahre“, überall sonst „dreihundert“ – angeglichen.
- 12 neue Tests (Folgeaufträge und fünfter Weg über die echten Dialoge, Kletterübergang, bedingte Tagespläne).

## 2.21.0 – 12. November 2026: Rat am Feuer

- **Die Hauptgeschichte läuft jetzt über die Gefährten.** Neuer Auftrag **„Rat am Feuer“** (`q_council`): Nach ihrer
  Questlinie fragt Lionora, wo der zweite Stern liegt, und trägt die Frage an alle sieben heran. Wer einen Platz am
  Feuer hat, trägt sie abends bei Thorwall vor.
- **Eine Szene mit allen sieben**, jede Figur mit ihrer eigenen Aufgabe im Gespräch (nach dem Spielleitfaden):
  Thorwall klärt, wer zuständig ist; Milo fragt nach dem zweiten Eingang (dem Wetterschacht); Pelaios will wissen,
  wer zahlt, wenn der Stollen geöffnet wird; Tibba merkt, dass die Königin zuhört; Allanon meldet sich, zuerst
  hineinzugehen; Yaevis liest die Spuren am Mundloch; Lionora stellt die Frage, die keiner gestellt hat – was im
  Jahr zwischen dem Fall und dem Schließen geschah. Vier Beiträge ändern sich, wenn die Questlinie der Figur
  abgeschlossen ist (Milo, Tibba, Allanon, Yaevis).
- Der Rat endet mit einer Abmachung (erst mit Vorsteher Aldric sprechen, dann graben) und den **Gaben der Sieben**
  für den Weg in den Silberstollen: Rauchkugel, Funkenpulver, zwei Krüge Lindenblütensud, zwei Heiltränke, zwei
  Fackeln, ein Seil; dazu 300 EP und ein Eintrag in der Chronik.
- **Nachprüfung zu 2.20** (siehe Prüfbericht): alles, was dort als ungeprüft stand, ist jetzt im Browser gespielt –
  zweite Wege und Enden, Lionoras Auftrag mit wirklich gelesenen Texten, alle 13 Ratschläge, beide Preisnachlässe im
  Handelsfenster, die Rauchkugeln, die Rückkehr der Füchsin, der Weg zur Brücke, die Kamera nach einem langen Lauf,
  und ein Durchlauf als Zwerg und Kämpfer.
- 2 neue Tests.

## 2.20.0 – 12. November 2026: Die Gefährten im Mittelpunkt

Die sieben Gefährten sind jetzt die wichtigsten Auftraggeber und Anlaufstellen im Tal: acht der 24 Aufträge kommen
von ihnen, und zu den übrigen geben sie Rat.

- **Erste Begegnung gleich nach dem Start:** Allanon räumt morgens die Weststraße frei – er steht wenige Schritte vor
  dem Startpunkt und lässt dich erst einmal mit anfassen. Bei ihm (und bei jeder anderen der sieben Figuren) kann
  „Sieben am Feuer“ beginnen.
- **Sieben Questlinien, eine je Figur**, jede nach ihrem Wesen gebaut:
  | Auftrag | Von | Worum es geht |
  |---|---|---|
  | Die dritte Fuge | Thorwall | Zwergenzeichen an der Silberlaufbrücke: Die Fuge geht nur mit Milos Griff (oder Steinkunde) auf. Dahinter liegt ein Schlusskeil vom Grauen Joch. Lohn: Thorwalls Fürsprache beim Schmied (10 % Nachlass). |
  | Der zweite Vorschlag | Milo | Ein Handel zwischen Weberin Hilde und Hausierer Brakk steckt fest. Zwei Auswege, zwei Enden: Salz auslegen oder beide Waren auf Almas Weidezaun. Danach lässt Brakk im Preis nach. |
  | Quitt | Pelaios | Klare Abmachung: drei Heringe nachschlagen, ein Seil besorgen, zwölf Gold – „nicht elf, nicht dreizehn“. |
  | Selbst gesehen | Tibba | Augenschein an der Alten Warte, dann ihr Kreidezeichen am Aufgang: Es verblasst an genau einer Stelle. |
  | Fyras Spur | Yaevis | Die Füchsin ist fort (und im Lager tatsächlich nicht mehr zu sehen). Spur am Ostufer, Schlinge am Südforst – wer sich erst hinsetzt, bekommt sie frei. Lohn: der Eschenfuchs (Amulett). |
  | Die ungestellte Frage | Lionora | Chronik und Steintafel selbst lesen: Es gibt nur einen Zeugen – und am Rand steht „Zwei fielen in jener Nacht“. Führt auf die Hauptgeschichte zu. |
  | Was ich übersehe | Allanon | Beobachtung am Wolfspfad für Almas Herde: Die Wölfin lahmt und hat Welpen. Allanon korrigiert sich. |
- **Anlaufstellen für die übrigen Aufträge:** Läuft ein Auftrag anderer Auftraggeber, hat die passende Figur dazu
  etwas zu sagen – Yaevis zu Goblinspuren und Wolfsbau, Tibba zur Alten Warte und den ruhelosen Gebeinen, Thorwall
  zum Silberstollen, Pelaios zum Brief und zum Jungen im Käfig (er gibt einmalig zwei Rauchkugeln mit), Milo zum
  Met-Botengang, Lionora zum Steinkreis und zum zweiten Stern, Allanon zum Mondkraut. 13 Ratschläge insgesamt.
- **Begegnung an der Brücke:** Nachmittags stehen Thorwall und Milo gemeinsam an der Fuge am westlichen Widerlager.
- Neue Gegenstände: Schlusskeil vom Grauen Joch, Tibbas Kreide, Eschenfuchs, Lindenblütensud. Brakk führt Steinsalz.
- Technik: Tiere können nach Spielstand ausgeblendet werden (Fyra); Weltobjekte, die erst mit einem Flag erscheinen,
  kennen jetzt auch ein Vorher und Nachher (Schlinge mit und ohne Füchsin).
- **Zwei Kamerafehler behoben** (beide gab es schon vorher):
  - Bei sehr niedriger Bildrate blieb nach einem Gespräch das enge Gesprächs-Sichtfeld stehen und wurde mit jedem
    weiteren Gespräch enger – am Ende klebte die Kamera scheinbar im Nacken der Spielfigur.
  - Nach dem Verlassen eines Innenraums blieb die Kamera auf dem engeren Innenraum-Abstand; jetzt fährt sie wieder
    auf den selbst gewählten Abstand zurück.
- 31 neue Tests.

## 2.19.0 – 12. November 2026: Die sieben Gefährten

- **Sieben vorgegebene Charaktere sind im Spiel** – Name, Volk, Klasse und Geschlecht wie in den Dateinamen der
  Porträts, das Aussehen nach den Bildern:
  | Name | Volk | Klasse | Aussehen im Spiel | Tagsüber |
  |---|---|---|---|---|
  | Yaevis (w) | Elfe (Waldelfe) | Waldläuferin | langes braunes Haar, Goldreif mit Blattwerk, grüner Umhang, Langbogen | Flussufer im Morgengrauen, Dämmerwald |
  | Tibba (w) | Gnomin | Hexenmeisterin | silberviolettes Haar streng zurückgebunden, violette Augen, große Ohren, glutroter Rock | Markt (fragt nach der Alten Warte), Friedhof |
  | Thorwall (m) | Zwerg | Kleriker | roter Bart in Zöpfen mit Goldringen, Kettenpanzer, Runenhammer | Tempel, Schmiede, Lager |
  | Pelaios (m) | Tiefling | Schurke | Widderhörner, dunkelblaue Haut, glühende Augen, Schattenkapuze | vormittags Arbeit im Lager, ab Mittag Markt und Goldener Krug, Nachtwache |
  | Milo (m) | Halbling | Schurke | schwarzer Wuschelkopf, grüne Augen | Markt und Schmiede, nachmittags im Lager |
  | Lionora (w) | Elfe (Hochelfe) | Magierin | blaue Haut, helles langes Haar, Silberreif, Runenstab, grünes Kleid | liest im Lager und im Tempel |
  | Allanon (m) | Mensch | Druide | dunkle Locken, Bartstoppeln, moosgrüner Umhang, Eichenstab | Mühlweg, Linde von Lindenbruch, Uferwiesen |
- **Neuer Ort: Lager der Gefährten** am Ostufer des Silberlaufs (Pfad von der Straße östlich der Brücke, Name auf
  der Karte): Feuerstelle mit Kessel, drei Zelte, sieben Schlafrollen, Wäscheleine, Vorräte, das „Reisebuch der
  Gefährten“ als Lesetext – und **Fyra, die Füchsin**, die zu Yaevis gehört und durchs Lager streift.
- **Tagesläufe:** Jeder der sieben hat einen eigenen Tag im Tal, einen eigenen Platz am Feuer (ab dem frühen Abend
  sitzen sie beisammen) und eine eigene Schlafrolle. Pelaios hält nachts Wache und schläft bis in den Vormittag.
- **Charakterführung nach dem Spielleitfaden** (festgehalten in `docs/GEFAEHRTEN.md`): Jede Figur hat ihre erste
  Reaktion, ihre Stimme, ihre Gesten und den Punkt, an dem ihre Laune kippt – in sieben Gesprächen und 44 Zurufen.
  - *Milo* schaut nach dem zweiten Ausgang, vermittelt Tauschgeschäfte, fragt „Was ist der zweite Vorschlag?“ –
    und reicht dir eine blaue Glasperle, die er eben noch selbst wollte (danach ist er sichtlich gelöster).
  - *Pelaios* hat die Hände an einem Seil und fragt, wer am Ende zahlt. Dass man ihn für einen Dieb hält, stellt er
    nicht richtig. Erfährt er von dem Jungen im Silberstollen, legt er das Seil hin und feilscht nicht mehr.
  - *Tibba* will wissen, was jemand selbst gesehen hat (wer in der Gruft der Alten Warte war, wird genau befragt).
    Manchmal bleibt ihr Blick hängen und sie fängt den Satz neu an – warum, vertraut sie erst an, wenn man am Feuer
    der Gefährten sitzt.
  - *Thorwall* nennt Namen und Anliegen und fragt, wer zuständig ist. Zeigt man ihm Silbererz aus dem Stollen, hält
    er es ins Licht und fragt nach Fundort und letztem Benutzer.
  - *Allanon* lässt dich mit anfassen, bevor er sich vorstellt, und lernt, was er aus dem Wald nicht kennt. Bei
    Wölfen hört er schlecht zu – und korrigiert sich, wenn sie besänftigt wurden.
  - *Yaevis* liest an Halmen und Stiefeln ab, woher du kommst, erklärt den Bogen mit der Hand statt mit Worten und
    stockt bei einer Frage zu Sylthari.
  - *Lionora* stellt die Frage, die keiner gestellt hat, gibt eine kleine Übung auf und lässt beim Mondaufgang einen
    Satz offen.
- **Neuer Auftrag „Sieben am Feuer“** (`q_company`): Im Dorf weicht man den sieben aus; Thorwall bittet
  geradeheraus darum, mit jedem von ihnen zu sprechen. Wer das tut, bekommt abends am Feuer den achten Platz und die **Münze der Gefährten** (Amulett, +12 Ausdauer,
  +2 Leben) sowie 200 EP. Tagsüber vertröstet Thorwall auf den Abend. Eintrag in der Chronik.
- **Gesprächskamera verbessert (für alle Figuren):**
  - Bei kleinem Gegenüber (Gnom, Halbling, Zwerg) rückt die Kamera zur Seite und tiefer – die Schulter der
    Spielfigur verdeckt das Gesicht nicht mehr.
  - Steht die Spielfigur mit dem Rücken an einem Hindernis (Wand, Baum, Feuer), wich die Kamera bisher bis dicht
    vor das Gesicht aus. Jetzt wählt sie eine Ansicht von der Seite.
  - Stehen andere Figuren dicht dabei (Lagerfeuer, Schankraum), stellt sich die Kamera nicht mehr in sie hinein
    und filmt nicht durch sie hindurch.
- Neue Modelle: Firstzelt, Schlafrolle, Fuchs. Neue Ausrüstung (nur an den Figuren): Goldreif mit Blattwerk,
  Schattenkapuze, Glutroter Rock, Runenstab. Neuer Gegenstand: Blaue Glasperle (Milos Geschenk).
- Der Hausierer Brakk und der Schmiedelehrling Brakka sind jetzt Geschwister (die Namensgleichheit ist Absicht und
  wird im Gespräch erklärt).
- 80 neue Tests (Vorgaben der sieben Figuren, Aussehen, erste Reaktion jeder Figur nach dem Spielleitfaden, Lager,
  Tagesläufe ohne Doppelbelegung, Auftrag, Inhaltsregeln der sieben Gespräche, Gesprächskamera).

## 2.18.0 – 12. November 2026: Weiler Lindenbruch und der Hausierer

- **Neuer Ort: Weiler Lindenbruch** an der Weststraße, keine zweihundert Schritt vom Startpunkt (Wegweiser am
  Abzweig, Name auf der Karte): Dorflinde mit Rundbank, Brunnen, Garnleine, Hühner im Hof, eingezäunte Weide mit
  sechs Schafen, Schlehenhag Richtung Westhain.
- **Zwei begehbare Häuser:** die Weberei Garnweber (Fachwerk, zwei Stockwerke, mit Webstuhl, Spinnrad und Hildes
  Musterbuch als Lesetext) und die Schäferhütte.
- **Drei neue Bewohner mit eigenem Tageslauf:**
  - *Hilde Garnweber*, Weberin – arbeitet morgens am Webstuhl, geht um halb zehn zu Fuß zum Markt von Eichenfurt
    und kommt mittags zurück.
  - *Alma Heidschnuck*, Schäferin (Halbling) – zieht tagsüber mit der Herde über die Weide, mittags im Hof.
  - *Brakk Kiepenkerl*, Hausierer (Ork) – läuft jeden Tag das Tal ab: morgens unter der Linde, mittags auf dem
    Markt, nachmittags am Wegkreuz im Osten, abends im Goldenen Krug. Handelt aus der Kiepe (siebter Händler) und
    erzählt, was er unterwegs hört: Gerüchte zu Weststraße, Südforst und Hohensteiner Straße, die sich nach dem
    Stand der Aufträge richten und auf die Orte abseits des Dorfs hinweisen.
- **Neuer Auftrag „Wolle für den Winter“** (`q_wool`): Die Glocke des Leithammels am Schlehenhag finden, Alma
  bringen, drei Vliese zu Hilde tragen. Lohn: 20 Gold, 150 EP und der **Lindenbrucher Wollumhang** (moosgrün,
  +2 Leben). Eintrag in der Chronik.
- **Neue Modelle und Bilder:** Dorflinde mit Bank, Trittwebstuhl mit halb gewebtem Tuch, Viehglocke (Weltmodell
  und eigenes Gegenstandsbild), Vlies.
- 21 neue Zurufe (Hilde, Alma, Brakk; Oswin und Berthold erwähnen Hildes Tuch). 30 neue Tests.

## 2.17.0 – 11. November 2026: Abnahmefassung

- **Inventar und Handel mit Pfeiltasten und Steuerkreuz:** Im Rucksack wählen die Pfeiltasten den Gegenstand,
  Eingabe (Controller: A) benutzt ihn oder legt ihn an. Im Handel gehen auf/ab durch die Liste, links/rechts
  wechseln zwischen Angebot und Rucksack, Eingabe kauft bzw. verkauft. Damit lassen sich Gespräche, Menüs, Inventar
  und Handel ganz ohne Maus bedienen.
- **Abnahmeblatt** `docs/ABNAHME.md`: Lieferumfang, Prüfstand, Zehn-Minuten-Prüfung, offene Punkte mit Begründung.
- Der Tageswechsel für „Den Kreis halten“ ist durch einen Test abgedeckt (Tagesflags werden gelöscht).
- 2 neue Tests.

## 2.16.0 – 11. November 2026: Controller und „Antwort aus dem Archiv“

- **Controller:** Ein angeschlossenes Gamepad (Standardbelegung) steuert das ganze Spiel – linker Stick Bewegung,
  rechter Stick Kamera, A Interagieren und Bestätigen, B oder Start Zurück und Menü, X Springen, Y Inventar,
  LB Rennen, RB Heiltrank, LT Schleichen, RT Karte, Ansicht Tagebuch, Steuerkreuz Auswahl in Gesprächen. Die Knöpfe
  folgen der gewählten Tastenbelegung (`src/engine/gamepad.ts`); die Belegung steht in der Hilfe (F1).
- **Neuer Auftrag „Antwort aus dem Archiv“** (`q_reply`, nach „Salz für das Tal“): Marek bringt einen Brief mit
  drei Siegeln für Gundula. Der Grenzvertrag hat eine zweite Hälfte – und einen zweiten Steinkreis jenseits des
  Passes, über den Salzstollen von Hohenstein, den niemand mehr hält. Ilvara erfährt, warum ihre Geschwister vom
  Berg schweigen. Der Auftrag schließt den Bogen im Tal und öffnet den Weg nach Hohenstein (15 Gold, 180 EP).
- Aufträge im Spielstand: 15 statt 14. 5 neue Tests.

## 2.15.0 – 11. November 2026: Gegenstandsbilder und „Salz für das Tal“

- **Gegenstandsbilder:** Alle Symbole in Inventar, Handel, Heldenbogen und Truhen haben einen dunklen Tintenrand und
  einen weicheren, tieferen Schatten – ein gemeinsamer Filter (`wrap` in `src/ui/icons.ts`) statt einzelner
  Überarbeitungen. Die Zeichnungen selbst sind unverändert.
- **Neuer Auftrag „Salz für das Tal“** (`q_salt`): Der Salzfuhrmann Marek will wissen, was die nächsten Wagen laden
  sollen. Thorgrim bestellt Härtesalz für die Esse, Mirella grobes Salz und Salzblüte für die Kräuter, Schwester
  Elinor feines Salz für die Tempelschwelle – jede Antwort erzählt ein Stück Handwerk. Belohnung: 25 Gold, 140 EP,
  zwei Brocken Steinsalz und dauerhaft **Fuhrmannspreise** bei Marek (15 % günstiger).
- Aufträge im Spielstand: 14 statt 13; der Abschluss steht in der Chronik. 1 neuer Test.

## 2.14.0 – 11. November 2026: Nachprüfung und sichtbare Folgen

- **Mareks Salzwagen steht am Alten Zollhaus**, sobald der Vertrag erneuert ist – vorher ist die Stelle leer.
  Dafür können Weltobjekte jetzt mit einem Flag erscheinen (`SHOW_FLAGS` in `src/engine/world.ts`, Gegenstück zu
  den Objekten, die mit einem Flag verschwinden), samt Kollision. Der Wagen lässt sich ansehen.
- **„Den Kreis halten“** ist erst nach dem Vertrag an den Steinen zu sehen (vorher ließ sich die Stelle anwählen
  und gab nur einen Hinweistext).
- **Nachgeprüft im Browser** (bisher offen): beide Enden von „Die schweigenden Steine“ und „Was Hadmar versprach“,
  Kauf, Verkauf und Wirkung der neuen Waren, das Kerbholz in der Köhlerhütte, Abend- und Nachtplätze von Ruprecht,
  Gundula und Marek. Einzelheiten in `docs/PRUEFBERICHT.md`.
- 1 neuer Test.

## 2.13.0 – 11. November 2026: Inhalt, Schritt 4 „Die Straße lebt wieder“

Sichtbare Folgen des erneuerten Vertrags und mehr Abwechslung im Südosten.

- **Neuer Händler: Marek Salzfuhr**, Salzfuhrmann aus Hohenstein – der erste Wagen, der nach dem erneuerten
  Vertrag wieder über den Pass kommt. Er steht tagsüber am Alten Zollhaus, abends am Kamin der Zöllnerin, und
  erzählt vom Pass (je nach Ende des Vertrags anders) und von Hohenstein, der Stadt auf dem Salzstock.
- **Neue Waren:** Brocken Steinsalz (+30 Ausdauer), Salzbrezel (+3 Leben, +15 Ausdauer), Hohensteiner Rauchwurst
  (+6 Leben); dazu Käse, Seil, Fackeln und Kerzen. Marek kauft Verbrauchsgüter und Materialien an.
- **Neue Nebentätigkeit „Den Kreis halten“:** Nach dem Vertrag lässt sich einmal am Tag das Moos von den Steinen
  des Kreises bürsten (fünf Sekunden ruhige Arbeit, 15 EP) – das, was Ruprechts Vater jedes Frühjahr tat.
- Gundula und Marek haben neue Zurufe; die Auftragsgegenstände der letzten Versionen tragen passende Symbole
  (Kohle, Schriftstück, Siegel) statt eines gemeinsamen.
- 2 neue Tests.

## 2.12.0 – 11. November 2026: Inhalt, Schritt 3 „Was Hadmar versprach“

Ein Handlungsbogen, der die neuen Orte im Südosten mit dem Dorf und seiner Gründung verbindet.

- **Neue Figur: Ilvara**, Sprecherin „derer unter den Kronen“ – des Waldvolks, mit dem der Dorfgründer Hadmar einst
  den Grenzvertrag schloss. Sie erscheint am Steinkreis, sobald der Vertrag wieder gelesen wurde, und erzählt, warum
  der Meiler ausgeht und der Pass verschüttet ist: Der Vertrag endete nicht durch Bruch, sondern durch Vergessen.
- **Neuer Auftrag „Was Hadmar versprach“** (`q_oath`): Feuer, Wort und Schrift zum Kreis bringen – Glut aus
  Ruprechts Meiler (nur, wenn er wieder brennt), Hadmars Siegel von Aldric im Rathaus, eine saubere Abschrift von
  Gundula. **Zwei Enden:** den Vertrag erneuern, wie er war (60 Gold, 260 EP), oder dem Wald den Hang über der
  Köhlerei zurückgeben (20 Gold, 300 EP und das Amulett „Blatt unter den Kronen“).
- **Folgen in der Welt:** Ruprecht, Gundula und Ilvara begrüßen die Spielfigur danach anders; neue Zurufe; Aldric
  erzählt, dass „Bis zu diesen Steinen das Feuer und die Axt“ als Trinkspruch über der Ratstür steht; beide Enden
  stehen in der Chronik.
- **Lesestoff:** das Zollbuch der Talstraße im Zollhaus (wie der Pass verstummte) und das Kerbholz des Köhlers in
  der Hütte („Frühjahr – Steine“, bis die Hand wechselt).
- Vier neue Gegenstände (Glutgefäß, Siegel des Dorfrats, Abschrift des Vertrags, Amulett). Aufträge im Spielstand:
  13 statt 12. 3 neue Tests; insgesamt 932.

## 2.11.0 – 11. November 2026: Inhalt, Schritt 2 „Steinkreis, Zollhaus, Kohle für die Esse“

- **Neuer Ort: Steinkreis im Südforst** – acht stehende Steine und ein Mittelstein auf einer Lichtung am Hügel, über
  einen Pfad hinter der Köhlerhütte zu erreichen.
- **Neuer Ort und neues begehbares Haus: Altes Zollhaus** an der Hohensteiner Straße (Schreibpult, Bücherregale,
  Kamin, Bett).
- **Neue Bewohnerin: Gundula Zehnt**, Zöllnerin und frühere Archivschreiberin aus Hohenstein – Tagesablauf zwischen
  Schlagbaum und Pult, Gespräch über Zoll, Pass und Stadt, sieben Zurufe.
- **Neuer Auftrag „Die schweigenden Steine“** (`q_circle`): Ruprecht gibt Kohlestift und Pergament; den Steinkreis
  finden, die Inschrift des Mittelsteins abreiben (eigene Texte mit Geschichte bzw. Arkanem), Gundula liest sie –
  ein Grenzvertrag der ersten Siedler mit dem Wald. **Zwei Enden:** Die Abreibung bleibt im Zollhaus fürs Archiv
  (45 Gold, 150 EP) oder geht zu Ruprecht, der den Kreis wieder pflegen will (10 Gold, 170 EP, Honigkuchen, Fackel).
- **Neuer Folgeauftrag „Kohle für die Esse“** (`q_delivery`): Nach dem „Kalten Meiler“ gibt Ruprecht den ersten Sack
  Holzkohle mit; Thorgrim nimmt ihn in der Schmiede entgegen (30 Gold, 110 EP).
- Drei neue Auftragsgegenstände (Kohlestift und Pergament, Abreibung, Sack Holzkohle), neues Weltobjekt Steinkreis
  mit Kollision für jeden Stein. Alle drei Abschlüsse stehen in der Chronik.
- Aufträge im Spielstand: 12 statt 10. 4 neue Tests; insgesamt 920.

## 2.10.0 – 11. November 2026: Inhalt, Schritt 1 „Köhlerei am Südforst“

- **Neuer Ort:** die Köhlerei am Südforst, südlich der Hohensteiner Straße – mit eigenem Pfad ab der Straße, auf
  Karte, Übersichtskarte und Kompass.
- **Neues begehbares Haus:** die Köhlerhütte (Kamin, Tisch, Bett, Vorräte).
- **Neuer Bewohner:** Ruprecht Schwarzhand, Köhler – Tagesablauf zwischen Meiler und Hütte, Gespräch mit zwölf
  Knoten (Handwerk, Wald, ein Hinweis auf einen Steinkreis im Südforst), acht Zurufe.
- **Neuer Auftrag „Kalter Meiler“** (`q_coal`): drei Zunderschwämme an den Birken des Südforsts sammeln (fünf
  Fundorte), den Kohlenmeiler neu entzünden (mit Naturkunde ein eigener Text), Ruprecht Bescheid sagen. Belohnung:
  35 Gold, 130 EP, zwei Fackeln. Der Abschluss steht in der Chronik.
- **Neuer Gegenstand:** Zunderschwamm. **Neues Weltobjekt:** Kohlenmeiler (`charcoal_kiln`) mit Kollision.
- Aufträge im Spielstand: 10 statt 9. 4 neue Tests (`tests/koehlerei.test.ts`).

## 2.9.0 – 11. November 2026: Aufwertung, Schritt 8 „Haare: Locken statt Zacken“

- **Strähnen mit runden Enden:** Die Büschel der Frisuren (kurz, lang, wild, geschoren, Pony) bleiben bis über die
  Mitte fast voll breit und laufen dann rund aus. Vorher verjüngten sie sich ab dem Ansatz geradlinig zur Spitze und
  lagen wie Zacken übereinander; jetzt liest sich das Haar als weiche, überlappende Locken (`lockWidth` in
  `src/engine/character/hair.ts`). Keine zusätzliche Geometrie.
- 1 neuer Test (Breitenverlauf der Strähne).
- **Weiter offen:** die Gegenstandsbilder.

## 2.8.0 – 11. November 2026: Aufwertung, Schritt 7 „Köpfe: Gesichtsform und Strähnen“

- **Gesichtsform:** Der Unterkiefer verjüngt sich stärker zum Kinn, das Kinn ist schmaler, die Wangenknochen treten
  deutlicher hervor, die Schläfen sind etwas tiefer eingezogen. Das Gesicht läuft nach unten zu, statt als Ei gleich
  breit zu bleiben. Gilt für Menschen, Elfen, Halbelfen, Tieflinge, Halblinge und Gnome; Orks und Zwerge behalten
  ihr breites Kinn.
- **Strähnen flacher:** Die Lagen der Haare (kurz, lang, wild) sind niedriger gestuft – das Haar wirkt weniger
  geschuppt.
- 1 neuer Test (Kieferverjüngung je Volk).
- **Weiter offen:** der Aufbau der Strähnen selbst (spitz zulaufende Büschel) und die Gegenstandsbilder.

## 2.7.0 – 11. November 2026: Aufwertung, Schritt 6 „Köpfe: Haare, Locken, Ohren“

- **Haare voller:** Kurze, lange, gebundene, lockige und wilde Frisuren liegen dicker auf dem Kopf (etwa ein Viertel
  mehr Volumen). Hüte und Helme rechnen mit dem neuen Volumen; die Grenze, ab der eine Frisur als füllig gilt, ist
  mitgewandert.
- **Locken:** runde Ringellocken, die auf dem Haar liegen. Vorher standen sie als offene Haken vom Kopf ab.
- **Runde Ohren** (Mensch, Zwerg, Gnom): größer und breiter, in der Mitte am weitesten abstehend – vorher wirkten sie
  an den größeren Köpfen wie kleine Zipfel. Spitze Ohren sind unverändert.
- **Haut:** etwas mehr Wangenröte, wärmerer Ohrrand.
- Dreiecksbudget der Köpfe (Fein ≤ 9 k) eingehalten; 1 neuer Test.
- **Nicht geändert:** die Schädelform selbst und der Aufbau der Strähnen.

## 2.6.0 – 10. November 2026: Aufwertung, Schritt 5 „Heldenvorschau und Gesprächsbild“

- **Heldenvorschau im Inventar und im Heldenbogen:** Zwischen den Ausrüstungsplätzen steht jetzt die eigene Figur,
  gerendert auf der Studiobühne der Heldenerschaffung – mit allem, was sie trägt. Anlegen und Ablegen ändert das
  Bild sofort. Die Plätze sitzen links und rechts der Figur statt auf einem Schattenriss.
- **Porträt im HUD:** Das Stufen-Medaillon oben links zeigt das Gesicht der Spielfigur, die Stufe steht als kleine
  Marke daran.
- **Aufnahme ohne Dauerlast:** Die Standbilder entstehen einmal je Änderung von Ausrüstung oder Spielstand
  (`CreatorStudio.snapshot`), unmittelbar vor dem nächsten Bild der Welt; im laufenden Spiel kostet die Vorschau
  nichts.
- **Gespräche näher am Gesicht:** Die Schulterkamera nutzt eine engere Brennweite und steht etwas weiter hinter der
  eigenen Figur – das Gegenüber ist deutlich größer im Bild, der Kopf im Vordergrund bleibt gleich groß.
- **Tastenhinweise treten zurück:** Die Hinweise unten rechts verblassen nach einer halben Minute (F1 zeigt die
  Steuerung jederzeit).
- 3 neue Tests (`tests/portrait.test.ts`).

## 2.5.0 – 10. November 2026: Aufwertung, Schritt 4 „Figuren 2 und Oberfläche 1“

**Figuren**

- **Umhang neu aufgebaut:** statt einer glatten Glocke, die die ganze Figur verdeckte, ein Schulterkragen und darunter
  eine Rückenbahn in tiefen Falten. Die Arme bleiben frei, Rüstung, Schild und Waffe sind von hinten zu sehen – das
  ist der Blick, den man im Spiel fast immer auf die eigene Figur hat. Faltenschatten liegen in den Eckenfarben
  (kostet nichts zur Laufzeit), der Saum folgt den Falten.
- **Augen:** rund ein Fünftel größer und runder (höhere Lidspalte, Iris und Pupille mitgewachsen, Lidschluss
  angepasst – Blinzeln schließt weiter vollständig). Der Ruheblick steht fast geradeaus; vorher stand die Iris beim
  Blickkontakt im inneren Lidwinkel, die Figuren schielten leicht.
- **Blickkontakt:** Bewohner schauen der Spielfigur in die Augen (deren tatsächliche Augenhöhe) statt auf einen
  festen Punkt in Brusthöhe – im Gespräch wirkten sie dadurch, als sähen sie zu Boden.
- **Ausdruck:** Stimmungen kneifen die Lider weniger zusammen (heiter, betrübt, aufgebracht, nachdenklich,
  verschmitzt); den Ausdruck tragen Brauen und Mund, die Augen bleiben lesbar.
- **Körper:** abfallende Schulterlinie (der Rumpf steigt über zwei Stufen zum Hals an, statt als flache Kante bis zur
  Schulter zu laufen), rundere Brust, locker gebeugte Ellbogen im Stand. Gilt für alle Völker und – über dieselben
  Rumpfquerschnitte – auch für Goblins und Skelette.

**Oberfläche**

- **Übersichtskarte im HUD:** runder Ausschnitt der Umgebung oben rechts, Blickrichtung oben, mit Dächern, Nordmarke
  und dem Ziel des verfolgten Auftrags (am Rand, wenn es außerhalb liegt). Ein Klick öffnet die große Karte;
  abschaltbar unter Einstellungen → Anzeige (`src/ui/minimap.ts`).
- **Karte neu gezeichnet:** Tinte und Aquarell auf Pergament statt eines hochskalierten Geländerasters. Fluss, Wege,
  Plätze und Brücken sind scharfe Linienzüge aus den Geländedaten, Wälder tragen Baumzeichen, Felder Schraffuren,
  Fels Berghaken; betretbare Häuser haben rote Dächer. Scharf auch beim Hineinzoomen (`src/engine/mapPainter.ts`).
- **Gespräche ohne HUD-Ballast:** Lebensanzeige und Übersichtskarte blenden im Gespräch aus (Kompass, Auftrag und
  Tastenhinweise taten das schon); es bleiben Uhrzeit, Ort und Gold.
- **Keine leeren Felder mehr:** Inventar und Handel öffnen mit dem ersten Gegenstand bzw. der ersten Ware im
  Detailfeld statt mit einer leeren Pergamentfläche.

10 neue Tests (`tests/figures.test.ts`, `tests/minimap.test.ts`); die Dreiecksbudgets der Figuren (Fern ≤ 3 k,
Mittel ≤ 9 k, Fein ≤ 25 k) gelten unverändert.

## 2.4.0 – 10. November 2026: Aufwertung, Schritt 3 „Figuren und Tastenbelegung“

- **Figuren, erster Schritt:** größerer Kopf (etwa 6,7 statt 7,6 Kopflängen), schmalere Schultern, schlankerer Hals –
  für alle Völker, an einer Stelle einstellbar (`FIGURE_STYLE` in `src/engine/character/proportions.ts`). Gesicht
  und Mimik tragen damit mehr vom Bild; Körpergröße, Beinlänge und Kollisionsradius bleiben unverändert.
- **Tastenbelegung frei wählbar** (Einstellungen → Tastenbelegung): 14 Aktionen für Bewegung, Handlungen und Fenster.
  Klick auf eine Taste, dann die neue drücken; liegt sie schon auf einer anderen Aktion, tauschen beide. Pfeiltasten,
  Eingabe, 1–8, Esc und F-Tasten bleiben fest. HUD, Interaktionshinweis, Hilfe und Tipps nennen die gewählten Tasten;
  wo der Browser das Tastaturlayout verrät, stehen die Zeichen der eigenen Tastatur darauf.
- Der Einstiegsauftrag nennt keine feste Taste mehr; der Tipp zum ersten Ansprechen nennt die gewählte.
- 6 neue Tests (`tests/keymap.test.ts`).

## 2.3.0 – 10. November 2026: Aufwertung, Schritt 2 „Hauptgeschichte, Angeln und Kochen“

- **Hauptgeschichte „Was aus den Sternen fällt“** (`q_main`, beginnt bei Aldric nach „Das Flüstern der Alten Warte“):
  Randnotiz in der Chronik, die vermauerte Schatzkammer im Silberstollen, das **Sternenherz**. Vier Wege, es zur
  Ruhe zu bringen – Elinors Kerze, Thorgrims Keile, Vex’ Bleikassette oder der eigene Stern –, vorbereitet im Dorf,
  entschieden am Sternenherz selbst. Welche Wege offenstehen, hängt vom Schicksal des Amuletts, von Volk, Talenten
  und Gold ab; Kerze und Keile kann jede Figur kaufen.
- **Epilog „Chronik von Eichenfurt“**: Nach dem Bericht schreibt Aldric das Jahr des Sterns in die Chronik – aus den
  Entscheidungen dieses Spielstands (Ausgänge aller Aufträge, friedlich gelöste Gefahren, Schluss je nach Weg). Der
  Text erscheint einmal von selbst und steht danach als letztes Kapitel in der Chronik im Rathaus.
- **Angeln am Silberlauf** (ohne Zufall): drei Angelstellen, sechs Fischarten; jede Art hat ihre Stelle und ihre
  Stunde und beißt einmal am Tag. Jasper leiht die Angelrute, nennt die Stunden und belohnt, wer alle sechs kennt.
- **Kochen bei Rosa**: Aus dem Fang und ein paar Münzen fürs Feuerholz macht sie sechs Gerichte, die deutlich
  besser stärken als der rohe Fisch. Alle Rezepte stehen auf der Karte; fehlt die Zutat, nennt die Zeile sie.
- Neu für Inhalte: Wege einer Welt-Aktion können eigene Effekte tragen (`WorldActionWay.effects`), Aktionen eine
  Wartezeit haben (`WorldActionDef.channel`). Elf Zurufe zur Hauptgeschichte, fünfzehn Gegenstände, ein Ort.
- Fortschritt der Spielstände zählt jetzt „Aufträge x/9“. Alte Spielstände laden unverändert.
- 18 neue Tests (`tests/main_story.test.ts`, `tests/fishing.test.ts`); drei bestehende Tests an die neuen Inhalte
  angepasst (Auftragsliste, Zähler, Flags aus Wege-Effekten).

## 2.2.0 – 10. November 2026: Aufwertung, Schritt 1 „Licht und Tiefe“

Erster Schritt der Aufwertung zum Zielbild (mehr Tiefe und Immersion bei weiterhin vollständig erzeugten Inhalten).
Zielhardware für „Hoch“ ist ab jetzt eine eigenständige Mittelklasse-Grafikkarte mit 60 Bildern/s; Onboard-Grafik
läuft unverändert auf „Mittel“ und „Niedrig“.

- **Umgebungsverdeckung** (nur „Hoch“, abschaltbar unter Einstellungen → Grafik): weiche Schatten in Ecken, unter
  Dachüberständen, Möbeln, Marktständen, Figuren und Grasbüscheln. Zwei Durchgänge in halber Auflösung aus der
  vorhandenen Tiefentextur, kein zusätzlicher Szenendurchgang (`src/engine/post/ao.ts`).
- **Schärfentiefe im Gespräch** (nur „Hoch“, nur bei filmischen Gesprächen): Die Dialogkamera stellt auf das Gesicht
  in der Bildmitte scharf, Hintergrund und Schulter im Vordergrund werden weich. Außerhalb von Gesprächen entstehen
  keine Kosten (`src/engine/post/dof.ts`).
- **Dichte Wiese** auf „Hoch“: etwa 12 statt 5 Grasbüschel je Quadratmeter in der Nähe, Reichweite 55 statt 45 m.
- Der Budget-Test für Gras prüft jetzt je Stufe: „Mittel“ bleibt unter dem alten Stand, „Hoch“ hat eine eigene
  Obergrenze (`tests/perf2_n.test.ts`).
- Messwerte und Prüfungen: `docs/PRUEFBERICHT.md`, Abschnitt „Aufwertung, Schritt 1“.

## 2.1.0 – 10. November 2026 (Übergabestand)

### Bedienung und Komfort
- Einstiegsauftrag **„Ankunft in Eichenfurt“**: Ein neues Spiel beginnt mit einem klaren Ziel (Berthold im Goldenen
  Krug) und endet beim ersten Gespräch selbsttätig (`autoEnding`).
- **Tipps beim ersten Mal** (Steuerung, Ansprechen, gesperrte Hürde, bemerkt werden, wenig Leben, Stufenaufstieg,
  Fluch, Überladen, Nacht); einmal je Spielstand, abschaltbar.
- **Einblendungen ohne Überlagerung**: gemeinsame Warteschlange für Auftragskarten und Ortsbanner, eigene Zeile für
  „Du wurdest bemerkt!“, Meldungen unter der Lebensanzeige bzw. über der Fähigkeitenleiste; während Gesprächen und
  Fenstern warten Auftragskarten, Meldungen stehen im Gespräch oben mittig.
- Spielfigur wird **durchscheinend**, wenn eine Wand die Kamera heranzieht.
- **Kompass** aufgeräumt (Ziel betont mit Entfernung, höchstens drei nahe Orte), **Karte** mit beschrifteten
  Anlaufstellen und ohne leeren Rand.
- Lebensanzeige mit **Name, Klasse und EP-Zahl**; Fähigkeitenleiste mit **Vorschau** kommender Fähigkeiten statt leerer
  Plätze.
- **Spielstände mit Vorschaubild** und Fortschritt (Stufe, erledigte Aufträge).
- Heldenerschaffung: scharfe Vorschau auf jeder Stufe, kein doppelter Hinweis, Reiter passen in kleine Fenster.
- Handel in schmalen Fenstern ohne leeres Detailfeld.
- Neue Einstellungen: **Oberflächengröße**, **Tipps anzeigen**, **Blitze abschwächen**, **Rennen umschalten**.

### Stabilität (Pflichtmechaniken für Browserspiele)
- **Bildratenbegrenzung** (Auto/30/60/Frei): Auto hält 60, schaltet bei dauerhaft unter 48 Bildern/s auf
  gleichmäßige 30, im Akkubetrieb 30; Anzeige der Grenze im FPS-Zähler.
- **Grafikkontext-Verlust** wird überstanden (Sichern, Wiederherstellen, Shader neu, sonst „Neu laden“).
- **Sicherer Start** nach abgebrochenem Laden oder frühem Absturz (eine Stufe niedriger, mit Hinweis).
- **Sichern beim Verlassen** des Tabs, **Pause bei Fensterwechsel** (Einstellung).
- **Nur ein spielender Tab** (zweiter Tab übernimmt, erster sichert und ruht).
- Shader werden beim Wechsel der Grafikstufe vorab übersetzt; dauerhafter Browserspeicher wird erbeten;
  Laufzeitfehler werden gemeldet statt verschwiegen.

### Leistung auf Onboard-Grafik (gemessen auf Intel Iris 5100)
- Eingebauter **Leistungstest** (Einstellungen → Grafik) mit GPU-Zeitmessung, CPU-Aufteilung, Ladeabschnitten.
- **Bau-Atlas** (ein Material für einfache Bauteile), geteilte Materialien für Figuren und Kreaturen, Laterne und
  Lichtkugel im Licht-Pool (Shader-Programme 139 → 78), Kleinkram-Sichtgrenze, übersprungene Matrizen ausgeblendeter
  Teile, gedrosselte Schattenkarte, kompaktes HDR-Ziel auf „Mittel“, Pixelbudget je Stufe.
- Dynamische Auflösung nach **GPU-Zeit** mit Wirkungskontrolle; automatische Anhebung der Qualitätsstufe bei
  gemessener Reserve.
- **Ladezeit** 17,7 s → 10,4–12,2 s: Bautexturen im Web Worker, Gebäude und Natur in Zeitscheiben.

## 2.0.0 – 9./10. November 2026: „RollBerry World“

- Umbenennung in **RollBerry World**; das Dorf heißt weiterhin Eichenfurt.
- **Heldensystem ohne Kampf und Würfel**: Volk, Klasse (6), Hintergrund (6), Werte Kraft/Geschick/Magie, 17 Talente,
  Fähigkeiten auf Stufe 1/3/5, Stufen 1–5. **Hürden statt Proben**: Etiketten wie [Überreden] oder [Kraft 4], jede
  Hürde mit einem Weg für jede Figur.
- **Gefahren statt Kämpfe**: zwölf Kreaturenarten, die bemerken, verfolgen und berühren; Gruppen werden vertrieben,
  besänftigt, gebannt, geködert, überredet oder durch einen Ritus gelöst. Getötet wird niemand.
- Vier neue Aufträge (Heulen am Waldrand, Die Krummzahn-Bande, Verschollen im Stollen, Ruhelose Gebeine) und der
  **Alte Silberstollen** als Dungeon.
- **Filmische Gespräche** (Schuss/Gegenschuss, Mimik, Gesten, Texttempo), lebendige Welt (Wetter, Tierleben,
  134 Zurufe, Tagesabläufe, generative Musik).
- **Leistungs-Überarbeitung** (Chargen mit Mehrfach-Zeichnen, Detailstufen, Impostor-Bäume, Schatten nach Bedarf,
  Rendern nach Bedarf) und **Verschönerung** (Figuren in drei Detailstufen mit Händen und Griffposen, Kreaturen,
  Gebäude, Innenräume, Natur).
- Korrektur der **Treppen** (alle Stufen, Podeste und Obergeschosse begehbar, eigener Prüfgang).
- Quick Wins: FXAA statt 4× MSAA als Standard, vorgebaute feine Figurenstufe, Texturgröße nach Stufe, wärmere
  Innenräume.

## 1.0.0 – 9. November 2026: „Die Chroniken von Eichenfurt“

- Spielbares 3D-Rollenspiel im Browser: Charaktergenerator mit zehn Völkern, Dorf Eichenfurt mit Tal, begehbare
  Häuser, fünfzehn Bewohner mit Dialogen und Tagesabläufen, Handel und Dienstleistungen, vier Aufträge (Met für den
  Goldenen Krug, Mondkraut für Mirella, Das Flüstern der Alten Warte, Ein Brief für die Brückenwache).
- Inventar, Tagebuch, Karte, Spielstände mit Export/Import; alles prozedural, offline lauffähig, auch als Einzeldatei.
