# RollBerry World – Die Chroniken von Eichenfurt

Ein 3D-Fantasy-Rollenspiel für den Browser, gebaut mit **Three.js** und **TypeScript**. Es soll sich wie ein
Pen-&-Paper-Abenteuer anfühlen, verzichtet aber auf Kampf, Würfel und Regelbögen.
Du wählst **Volk, Klasse und Hintergrund**. Dann erkundest du Eichenfurt, das umliegende Tal und den alten
Silberstollen und sprichst mit 31 Bewohnern und Durchreisenden – unter ihnen die sieben Gefährten am Silberlauf.

Gefahren wie Wölfe, Goblins, Spinnen oder Untote meisterst du mit den Fähigkeiten deiner Klasse, mit Talenten,
Gegenständen und guten Worten. Getötet wird nichts. Was deine Figur kann, entscheidet, welche Wege ihr offenstehen.

Alle Inhalte werden **prozedural im Browser erzeugt**: Modelle, Texturen, Klänge, Musik und Wetter. Es gibt keine
externen Assets. Nach dem Build läuft das Spiel **vollständig ohne Netzwerk**, auch als einzelne HTML-Datei.

| | |
|---|---|
| ![Hauptmenü](docs/bilder/hauptmenue.jpg) | ![Heldenerschaffung](docs/bilder/charaktergenerator.jpg) |
| ![Gespräch](docs/bilder/dialog.jpg) | ![Gefahr am Wolfsbau](docs/bilder/woelfe.jpg) |
| ![Silberstollen](docs/bilder/stollen.jpg) | ![Heldenbogen](docs/bilder/heldenbogen.jpg) |

**Version 3.5.0.** Abnahmeblatt: `docs/ABNAHME.md`. Übergabe (Betrieb, Veröffentlichen, Aufbau, Prüfstand, offene Punkte, nächste Schritte):
[`docs/UEBERGABE.md`](docs/UEBERGABE.md) · Versionsgeschichte: [`CHANGELOG.md`](CHANGELOG.md) · Erweitern:
[`docs/ERWEITERN.md`](docs/ERWEITERN.md) · Prüfungen: [`docs/PRUEFBERICHT.md`](docs/PRUEFBERICHT.md)

---

## Schnellstart

Du brauchst **Node.js 20 oder neuer** (getestet mit Node 22) und einen Browser mit WebGL 2: Chrome, Edge, Firefox
oder Safari 16+.

```bash
npm install          # einmalig, benötigt Netzwerk
npm run dev          # Entwicklungsserver: http://localhost:5173
```

### Build & Offline-Betrieb

```bash
npm run build        # Typprüfung + Produktions-Build nach dist/ + eigenständige Einzeldatei
npm run preview      # liefert dist/ lokal aus: http://localhost:4173
```

| Ergebnis | Verwendung |
|---|---|
| `dist/index.html` + `dist/assets/` | über einen lokalen Webserver ausliefern. Three.js liegt in einem eigenen, lange cachebaren Chunk; dazu kommen vorkomprimierte `.gz`- und `.br`-Dateien. |
| `dist/rollberry-world-standalone.html` | **eine einzige Datei** mit eingebettetem JavaScript, CSS und Schriften. Per Doppelklick im Browser öffnen; kein Server und kein Netzwerk nötig. |

### Tests

```bash
npm test             # Vitest: 71 Suites, 1251 Tests (Heldensystem, Kreaturen, Dialoge, Quests, Handel, Speichern, Leistung, Robustheit, Bedienung …)
npm run typecheck    # TypeScript strict
npm i -D playwright && npx playwright install chromium   # einmalig für den Browser-Test
npm run build && npm run e2e                             # Ende-zu-Ende im echten Browser
```

Optionen für den E2E-Test:

| Variable | Wirkung |
|---|---|
| `E2E_URL=http://localhost:5173/` | gegen den Dev-Server testen |
| `E2E_SHOTS=./e2e-shots` | Screenshots speichern |
| `E2E_RACES=human,orc` | nur ausgewählte Völker |
| `E2E_VIEWPORT=1280x720` | Fenstergröße |

Der Test blockiert alle Anfragen an fremde Hosts und wertet sie als Fehler. So wird zugleich der Offline-Betrieb geprüft.

Die Grafikstufe lässt sich beim Start über die Adresse vorgeben, z. B. `http://localhost:4173/?quality=high`.
Ohne Angabe wählt „Automatisch“ die Stufe passend zur Grafikkarte; unter Software-WebGL ist das „Niedrig“.

---

## Steuerung

| Aktion | Taste / Maus |
|---|---|
| Gehen / Laufen / Springen | **W A S D** oder Pfeiltasten / **Umschalt** halten (oder umschalten, siehe Einstellungen) / **Leertaste** |
| Schleichen an/aus | **X** (langsamer, Kreaturen bemerken dich später) |
| Kamera drehen / Abstand | rechte Maustaste halten oder linke ziehen / **Mausrad** |
| Interagieren (sprechen, Tür, Truhe, Schloss, Falle …) | **E** oder Linksklick auf das markierte Ziel |
| Klassenfähigkeiten | **1 – 4** (oder Klick auf die Fähigkeitenleiste) |
| Fähigkeits-Gegenstände (Weihwasser, Funkenpulver, Köder, Rauchkugel) | **5 – 8** |
| Heiltrank | **Q** |
| Inventar / Held / Tagebuch / Karte | **I** / **C** / **J** / **M** (im offenen Fenster wechseln dieselben Tasten die Seite) |
| Stufenaufstieg (wenn bereit) | **L** |
| Im Gespräch: Antwort / weiter / Verlauf | **1 – 9** / **Leertaste** / **V** |
| Menü, Fenster schließen / Hilfe | **Esc** / **F1** oder **H** |
| Schnellspeichern / Schnellladen | **F5** / **F9** |

Die Tasten für Bewegung, Handlungen und Fenster lassen sich unter **Einstellungen → Steuerung** ändern; die
Tabelle zeigt die Standardbelegung. Pfeiltasten, Eingabe, 1–8, Esc und die F-Tasten bleiben fest.

---

## Der Held – ohne Würfel, ohne Regelbogen

| Baustein | Inhalt |
|---|---|
| **Volk** (10) | Mensch, Hochelf, Waldelf, Zwerg, Halbling, Gnom, Halbelf, Ork, Tiefling, Drachengeborener. Jedes Volk hat einen Wertebonus, Talente und eine Eigenheit (z. B. Glück der Halblinge, Steinkunde der Zwerge, Drachenodem). Menschen wählen ein Bonustalent. |
| **Klasse** (6) | Kämpfer, Magier, Schurke, Kleriker, Waldläufer, Barde. Die Klasse legt Grundwerte, Talente, Startausrüstung und **Fähigkeiten** fest: zum Start eine, weitere auf Stufe 3 und 5, Verbesserungen auf Stufe 2 und 4. |
| **Hintergrund** (6) | Akolyth, Volksheld, Krimineller, Gelehrter, Soldat, Unterhalter. Er bringt zwei Talente, ein Merkmal, Startgegenstände und Gold. Bewohner und Händler reagieren darauf. |
| **Werte** | Leben, **Kraft**, **Geschick**, **Magie** (1–6). Bei jedem Stufenaufstieg steigt ein Wert deiner Wahl. |
| **Talente** (17) | Ja/Nein-Fähigkeiten wie Überreden, Einschüchtern, Schleichen, Schlösser knacken, Fallenkunde, Spürsinn, Tierkunde, Arkanes Wissen oder Glaube. |
| **Erfahrung** | Für gelöste Aufträge, friedlich gelöste Gefahren, gemeisterte Hürden und Entdeckungen. Stufe 1–5. |

**Hürden statt Proben.** Ob etwas gelingt, entscheiden deine Figur und deine Wahl, kein Zufall:

- **Gespräche:** Gesprächsoptionen tragen ein Etikett wie **[Überreden]**, **[Kraft 4]**, **[Schurke]**, **[Zwerg]** oder **[Soldat]**. Passt deine Figur nicht, bleibt die Option sichtbar, ist aber gesperrt und nennt den Grund.
- **Welt-Aktionen:** Felsbrocken, Balken, Spinnweben, Gebeine und Käfige bieten mehrere Wege an; einer genügt.
- **Schlösser:** Sie öffnen sich mit Schlüssel, Diebeswerkzeug, Tüftelei oder Kraft.
- **Fallen:** Wer Fallenkunde hat, erkennt Fallen rechtzeitig und kann sie entschärfen. Alle anderen tappen hinein.
- **Verstecke:** Verborgene Truhen und Fundstücke zeigen sich nur aufmerksamen Figuren.
- **Jede Hürde hat einen Ausweg**, den jede Figur gehen kann, etwa mit Gold, einem Gegenstand oder einem Umweg.

## Gefahren statt Kämpfe

Kreaturen ruhen, wittern, verfolgen und berühren dich. Eine Berührung kostet Leben und stößt dich zurück; **Schutz**
aus deiner Ausrüstung mildert den Schaden. Mit **Schleichen** und im Schutz der Nacht bleibst du länger unbemerkt; eine Fackel verrät dich früher.

Eine Gruppe gilt als gelöst, wenn an ihrem Heimatort eine passende Wirkung greift:

- vertreiben (Kampfschrei, Funkenpulver)
- besänftigen (Tiere beruhigen, Schlaflied)
- bannen (Heiliges Licht, Weihwasser)
- ködern (Fleischköder)
- verhandeln (Krummzahn)
- einen Ritus vollziehen (Gebeine bestatten)

Die Art der Lösung hat Folgen: Vertriebene Wölfe kehren nicht zurück, ein bezahlter Goblinboss hält Wort. Fällt
dein Leben auf null, wirst du ohnmächtig und erwachst im Tempel. Der Schwierigkeitsgrad in den Einstellungen regelt
Wahrnehmung und Schaden der Gefahren.

## Welt & Aufträge

- **Eichenfurt** hat 19 Gebäude und **neun begehbare Orte**: Taverne, Laden, Schmiede, Kräuterstube, Tempel,
  Rathaus, Wohnhaus Mahlstein, Gruft und den **Alten Silberstollen**.
- Der Silberstollen ist ein Dungeon aus einer ASCII-Karte, rund 70 × 50 m groß, mit Fallen, Rattenbau,
  Spinnenhöhle, Goblinlager, Käfigen und einem verschütteten Gang.
- Die Umgebung umfasst Dämmerwald, Mondlichtung, den Fluss Silberlauf mit Brücke, Hof Grünwiese, Wolfsbau,
  Goblinlager und die Ruine Alte Warte.
- **Ein Einstieg, siebenundzwanzig Aufträge und eine Hauptgeschichte**, alle ohne Gewalt lösbar (neu in 2.10–2.16 im Südosten des Tals: „Kalter Meiler“, „Die schweigenden Steine“, „Kohle für die Esse“, der Bogen „Was Hadmar versprach“, „Salz für das Tal“ und „Antwort aus dem Archiv“; neu in 2.18 im Westen: „Wolle für den Winter“ im Weiler Lindenbruch; neu in 2.19: „Sieben am Feuer“ mit den sieben Gefährten; neu in 2.20: sieben Questlinien der Gefährten, die damit die wichtigsten Auftraggeber im Tal sind; neu in 2.21/2.22: „Rat am Feuer“ und drei Folgeaufträge, die auf einen fünften Weg der Hauptgeschichte führen):

  | Auftrag | Inhalt |
  |---|---|
  | Ankunft in Eichenfurt | Einstieg: Weg zum Goldenen Krug, endet beim ersten Gespräch mit Berthold |
  | Met für den Goldenen Krug | Botengang mit Entscheidung |
  | Mondkraut für Mirella | Sammelauftrag |
  | Das Flüstern der Alten Warte | Runenrätsel, Gruft, Fluch, drei Ausgänge |
  | Ein Brief für die Brückenwache | Botengang |
  | Heulen am Waldrand | Wölfe vertreiben oder besänftigen |
  | Die Krummzahn-Bande | Goblins: verhandeln oder Tribut zahlen |
  | Verschollen im Stollen | Till aus dem Käfig befreien |
  | Ruhelose Gebeine | Untote mit einem Ritus zur Ruhe betten |
  | Kalter Meiler | Köhlerei am Südforst: drei Zunderschwämme an den Birken sammeln und Ruprechts Meiler neu entzünden |
  | Kohle für die Esse | Botengang: der erste Sack Holzkohle für Thorgrims Schmiede |
  | Die schweigenden Steine | Steinkreis im Südforst: die Inschrift des Mittelsteins abreiben, Gundula liest sie; zwei Ausgänge |
  | Was Hadmar versprach | Der vergessene Grenzvertrag zwischen Dorf und Wald: drei Pfänder, zwei Ausgänge |
  | Salz für das Tal | Bestellungen von Thorgrim, Mirella und Elinor für den Salzfuhrmann Marek einholen; dauerhaft günstigere Preise bei ihm |
  | Antwort aus dem Archiv | Der Brief aus Hohenstein mit drei Siegeln – der zweite Kreis jenseits des Passes |
  | Wolle für den Winter | Weiler Lindenbruch: die Glocke des Leithammels finden, Wolle zur Weberin tragen, Umhang als Lohn |
  | Sieben am Feuer | Die sieben Gefährten (Yaevis, Tibba, Thorwall, Pelaios, Milo, Lionora, Allanon) im ganzen Tal kennenlernen; abends der achte Platz am Feuer |
  | Die dritte Fuge (Thorwall) | Zwergenzeichen an der Brücke; die Fuge geht nur mit Milos Griff auf |
  | Der zweite Vorschlag (Milo) | Festgefahrener Handel zwischen Weberin und Hausierer, zwei Enden |
  | Quitt (Pelaios) | Drei Heringe, ein Seil, zwölf Gold – genau wie abgemacht |
  | Selbst gesehen (Tibba) | Augenschein und Kreidezeichen an der Alten Warte |
  | Fyras Spur (Yaevis) | Die Füchsin ist fort: Spur am Ufer, Schlinge am Südforst |
  | Die ungestellte Frage (Lionora) | Wer hat gesehen, dass es ein Stern war? Führt auf die Hauptgeschichte zu |
  | Was ich übersehe (Allanon) | Beobachtung am Wolfspfad für Almas Herde |
  | Rat am Feuer (Lionora, Thorwall) | Wo ist der zweite Stern? Szene mit allen sieben am Feuer; Abmachung und Gaben für den Weg in den Stollen |
  | Wo die Luft zieht (Milo, Pelaios) | Wetterschacht am Nordhang finden, Knotenseil festmachen – zweiter Zugang zum Silberstollen |
  | Wer vor uns da war (Yaevis, Aldric) | Drei Spuren am Mundloch; die dritte führt zum Vorsteher, der nachts am Tor horcht |
  | Das Jahr dazwischen (Lionora, Thorwall, Tibba) | Zwergenkerben, Ratsbuch und Tibbas Satz: was Valdrun tat, bevor der Stollen geschlossen wurde |
  | **Was aus den Sternen fällt** | Hauptgeschichte nach der Alten Warte: der zweite Stern im Silberstollen, fünf Wege, fünf Ausgänge (neu: die Wache der Sieben), Epilog in der Chronik von Eichenfurt |

- **Angeln am Silberlauf:** drei Angelstellen, sechs Fischarten. Kein Zufall – jede Art hat ihre Stelle und ihre
  Stunde und beißt einmal am Tag. Jasper leiht die Rute und kennt die Stunden. Rosa im Goldenen Krug kocht aus dem
  Fang sechs Gerichte, die besser stärken als der rohe Fisch.

- **Lebendige Welt:**
  - Wetter wechselt zwischen klar, Wolken, Nebel, Regen und Gewitter, mit nassen Oberflächen, Regenvorhang und Donner.
  - Tierleben: Singvögel, Krähen, Schmetterlinge, Glühwürmchen, Fledermäuse, springende Fische.
  - Wind treibt Laub und Pollen, in der Ferne steigt Kaminrauch auf.
  - **278 Zurufe** der Bewohner im Vorbeigehen, je nach Ort, Tageszeit, Wetter, Klasse und Questfortschritt – was
    einen Ort voraussetzt, hört man nur dort (Hildes „Fass ruhig an“ am Tuchstand, nicht auf der Landstraße).
  - Tagespläne rechnen mit den Wegen (ein Gang quer durchs Dorf dauert eine Spielstunde): Wer laut Tagebuch
    „vormittags am Markt“ steht, steht dann auch dort. Begrüßungen richten sich nach dem Ort, an dem man jemanden
    antrifft, und unterwegs fällt sie neutral aus.
  - Bewohner sind unterwegs: Die Weberin Hilde geht vormittags vom Weiler Lindenbruch zum Markt, der Hausierer
    Brakk läuft jeden Tag das Tal ab (Lindenbruch, Markt, Wegkreuz, Goldener Krug) und erzählt Gerüchte, die sich
    nach dem Stand der Aufträge richten; die Schäferin Alma zieht mit ihrer Herde über die Weide.
  - **Die sieben Gefährten** lagern am Ostufer des Silberlaufs (Zelte, Feuer, die Füchsin Fyra). Tagsüber sind sie
    einzeln im Tal unterwegs – Dämmerwald, Markt, Friedhof, Tempel, Schmiede, Linde von Lindenbruch –, abends sitzen
    sie am Feuer (vollzählig von etwa 19:30 bis 21:30 Uhr, auf sieben Sitzklötzen), nachts hält einer Wache. Sie sind die wichtigsten Auftraggeber (zwölf von 28 Aufträgen) und geben
    Rat zu den übrigen; Allanon ist die erste Figur, der man nach dem Start begegnet. Wie jede der sieben spricht
    und handelt, steht in
    [`docs/GEFAEHRTEN.md`](docs/GEFAEHRTEN.md).
  - Tagesabläufe aller Bewohner und generative Musik.
- **Filmische Gespräche:**
  - Kamera über die Schulter mit Schuss und Gegenschuss sowie dezenten Kinobalken.
  - Mimik und Gesten je Stimmung.
  - Text erscheint Zeichen für Zeichen, mit Namensschild, Stimmungsfarbe und Gesprächsverlauf.
- **Inventar, Handel und Dienstleistungen:**
  - Händler mit begrenztem Gold und Bestand.
  - Übernachten, Heilen und Fluch aufheben.
  - Rucksack mit 24 Plätzen je nach Volk; jeder Stapel belegt einen Platz, Ausgerüstetes und Questgegenstände belegen keinen.
- **Spielstände:**
  - Gespeichert wird automatisch, aber nicht, solange dich eine Kreatur bemerkt hat.
  - Fünf Plätze, Schnellspeichern sowie Export und Import als JSON. Jeder Platz zeigt Stufe und erledigte
    Aufträge („Aufträge 3/28“).
  - Das Format ist versioniert und durch eine Prüfsumme geschützt.
  - Alte Spielstände (v1) werden migriert; die Heldenerschaffung wird dann beim Laden nachgeholt.

## Aussehen und Detailstufen

Der Stil bleibt stilisiert und freundlich, ist aber deutlich detailreicher, besonders bei den Figuren. Die feinsten
Details gibt es nur aus der Nähe, im Gespräch und in der Heldenerschaffung (siehe Leistung).

- **Gesichter:** modellierte Schädel- und Gesichtsformen je Volk, Augen mit Iris, Pupille, Glanzpunkten, Lidern und
  Wimpern, Brauen aus Strähnen, Lippen mit Mundinnenraum, Ohren mit Muschel. Mimik, Blinzeln, Blick und
  Lippenbewegung nutzen die neuen Lider, Brauen und Lippen.
- **Haare und Bärte:** Strähnen statt Kappen, Pony, Scheitel, geflochtene Zöpfe, Dutt; Zwergenbärte mit Zöpfen und
  Bartringen. Hörner mit Rillen, Ork-Hauer, Drachenköpfe mit Schuppenplatten.
- **Bewegung (3.3):** Jeder Finger bewegt sich für sich und schließt sich um den gehaltenen Gegenstand; Umhänge
  verhalten sich wie Stoff, lange Haare, Zöpfe und Bärte schwingen mit, im Freien auch im Wind.
- **Licht und Oberflächen (3.4):** Auf „Hoch“ und „Ultra“ spiegeln Metall, Glas, poliertes Holz, Haut und Augen ihre Umgebung,
  im Freien den Himmel, in Räumen den Raum. Holz, Stein, Putz und Gewebe haben eine feine Struktur für Relief und Glanz. Das
  Pflaster besteht aus einzelnen Steinen und läuft in der Wiese aus.
- **Stufe „Ultra“ (3.4):** zusätzlich feine Schatten nahe der Figur, Licht, das von Wänden und Böden zurückkommt, Dunst mit
  Lichtbahnen, ruhigere Kanten und seitliches Gesichtslicht mit Schatten im Gespräch. Nur von Hand wählbar.
- **Körper und Kleidung:** Hände mit Daumen und Fingern, die Werkzeuge und Waffen greifen; weichere Körperformen;
  Kleidung mit Säumen, Nähten, Kragen, Gürteln mit Schnalle, Taschen und Schnürung; Stiefel mit Sohle und Schaft;
  Rüstung mit Platten, Nieten und Kettenhemd. Waffen mit umwickelten Griffen und Hohlkehlen.
- **Licht für Figuren:** Im Gespräch hellt ein weiches Gesichtslicht von der Kameraseite das Gesicht im Bild auf,
  wie beim Film. Es nutzt einen Platz der vorhandenen Punktlichter und kostet nichts zusätzlich. In Innenräumen und
  nachts hellt ein leichtes Aufhelllicht die Figuren auf, damit die Spielfigur im Gegenlicht der Lampen nicht
  schwarz wirkt. Die gemalten Glanzlichter in den Augen folgen dem Umgebungslicht. Die Heldenerschaffung hat ein
  Dreipunktlicht wie im Fotostudio.
- **Materialien:** weiche Haut mit warmem Streulicht, Stoffbindung, Lederkörnung, Haarglanz, gehämmertes Metall,
  Holzmaserung und glänzende Augen. Alles in den bestehenden Materialien, ohne zusätzliche Drawcalls.
- **Kreaturen:** Fell mit Zeichnung, Augen mit Glanz, Pfoten und Krallen; behaarte, gegliederte Spinnenbeine;
  Goblins mit Ausrüstung und Trophäen, Krummzahn mit Knochenkrone; Skelette mit modellierten Knochen und rostigen
  Rüstungsresten.
- **Dorf und Innenräume:** neue Texturen für Putz, Fachwerk, Stein, Ziegel und Holz mit Verwitterung; Regenrinnen,
  Hauszeichen, Türbeschläge, lebendigere Marktstände; Tischdecken und Kerzenwachs in den Innenräumen, auf „Hoch“
  zusätzlich Wandschmuck, Spinnweben und Lichtflecken; Silberadern und Grubenholz im Stollen.
- **Natur und Licht:** mehr Bodenvielfalt mit Blumenhorsten, vollere Baumkronen, Tannen in Etagen, schönere
  Tageszeiten am Himmel, Wasser mit mehr Tiefe und eine Farbabstimmung je Tageszeit, Wetter und Innenraum.
- **Licht und Tiefe (2.2, nur „Hoch“):** Umgebungsverdeckung gibt Ecken, Dachüberständen, Möbeln, Figuren und
  Grasbüscheln weiche Schatten; im filmischen Gespräch stellt die Kamera auf das Gesicht scharf und zeichnet
  Hintergrund und Vordergrund weich; die Wiese ist gut doppelt so dicht.

**Detailstufen:** Figuren und Kreaturen gibt es in drei Stufen (fern, mittel, fein) mit gleicher Silhouette und
gleichem Skelett.

| | fern (ab 35 m) | mittel | fein |
|---|---|---|---|
| Dreiecke je Figur | ≤ 3 k | ≤ 12 k | ≤ 56 k |
| wann | weit weg | Normalfall | Spielfigur bei naher Kamera, Gesprächspartner, Heldenerschaffung, die nächsten Bewohner |

Die feine Stufe wird **im Voraus über mehrere Bilder verteilt** gebaut (höchstens 3 ms je Bild), sobald sich ein
Bewohner nähert oder als Gesprächspartner in Frage kommt, und dann zwischengespeichert – das Umschalten ruckelt
nicht. Nur feine Figuren nutzen die vollen Oberflächen-Materialien; mittlere und ferne eine vereinfachte Variante
ohne Feinstruktur (beide Varianten werden beim Laden vorkompiliert). Wie viele
Bewohner gleichzeitig fein sein dürfen, steht in `quality.ts` (`characterDetailDistance`, `characterDetailMax`):
Hoch bis 14 m und höchstens zwei, Mittel und Niedrig keine. Spielfigur und Gesprächspartner sind davon
ausgenommen; auf Niedrig sind Figuren nur im Gespräch fein.

## Leistung (Best Practices)

Die Grafik wurde messbasiert überarbeitet. Zuerst wurden Kosten je Szene, Ursachen und CPU-Profil gemessen, dann
die Schritte umgesetzt, dann vorher und nachher verglichen. Alle Budgets je Stufe stehen zentral in
`src/engine/quality.ts`.

| Bereich | Maßnahme |
|---|---|
| **Qualität automatisch** | Die Einstellung „Automatisch“ (Standard) erkennt die Grafikleistung beim Start (unbekannte Grafik: Mittel), stuft bei dauerhaft zu niedriger Bildrate ab und hebt bei **gemessener** Reserve (GPU-Zeitmessung) eine Stufe an. Die **dynamische Auflösung** richtet sich nach der gemessenen GPU-Zeit: Sie senkt nur, wenn die Grafikkarte bremst, und steigt wieder, sobald sie Luft hat (mit eingeschaltetem MSAA ist das Abschalten von MSAA ihre erste Sparstufe). |
| **Pixelkosten** | Das Pixelverhältnis ist gedeckelt (Hoch 1,5 statt 2), dazu ein **Pixelbudget** je Stufe (Hoch ≈ 1440p, Mittel ≈ 1080p, Niedrig ≈ 1536×864) für hochauflösende Laptop-Bildschirme. Der Kontext hat kein eigenes MSAA. Mittel rendert in ein kompaktes HDR-Ziel (R11G11B10F, halbe Bandbreite). Geglättet wird per **FXAA** im Abschluss-Pass, auch auf „Hoch“; 4× MSAA gibt es als Einstellung „Kantenglättung: MSAA“ (schärfer, deutlich teurer). Bautexturen werden auf Mittel/Niedrig mit halber Kantenlänge hochgeladen. Bloom läuft ab viertel Auflösung und entfällt, wenn er nicht sichtbar ist. Es gibt 6/4/2 statt 10 echte Punktlichter; Laternen und Fenster leuchten über ihr Material. |
| **Gebäude und Requisiten** | Die Geometrie ist je Material zu **einer indizierten Charge** zusammengeführt (vorher nicht indiziert). Sie ist nach 16-m-Zellen sortiert und wird per Mehrfach-Zeichnen (`WEBGL_multi_draw`) mit einem Drawcall je Material gezeichnet, nur für sichtbare Zellen. **Detailstufen:** Kleinteile ab 40 m, Details ab 90 m, Fernform ab 140 m. Kleinteile werfen keine Schatten. |
| **Natur** | Bäume aus Blattkarten in drei Stufen bis zum **Impostor** (instanzierte Billboards), nahe Zellen zuerst gezeichnet. Ihren Schatten wirft eine eigene sparsame Form (deckende Ballen mit wenigen Blattkarten am Rand). Der Gelände-Shader ist billiger (Makrofarbe im Vertex, Detailmuster nur nah), das Gelände liegt in feineren Kacheln. Gras dünnt mit der Entfernung aus und ist opak, ohne Schatten. Wege und Fluss sind in Kacheln. Wolken und Rauch richten sich nach der Qualitätsstufe. |
| **Schatten** | Die Schattenkarte folgt dem Blick, ist auf Texel und Sektoren gerastert und wird nur bei Bedarf neu gezeichnet. Schattenwerfer gibt es nur im Umkreis. Figuren werfen Schatten über einen einfachen Stellvertreter (ein Draw statt 2–4). |
| **Figuren** | Animations-LOD nach Entfernung und Sichtkegel, Ausblenden in der Ferne (die Simulation läuft weiter). Ruhende Skelette werden eingefroren: keine Matrix- und Knochen-Uploads. Mimik gibt es nur nah. **Drei Geometriestufen** (fern ≤ 3 k, mittel ≤ 12 k, fein ≤ 56 k Dreiecke; seit 3.0 höher, weil Haare und Bärte aus Strähnen bestehen) am selben Skelett; fein nur nah, im Gespräch und für höchstens zwei Bewohner gleichzeitig, erst bei Bedarf gebaut. Feinstruktur der Oberflächen nur bei feinen Figuren. |
| **CPU** | Kamera-, Interaktions- und Kollisionsabfragen laufen nur bei Bewegung. Pro Bild gibt es keine Allokationen in heißen Pfaden. Das HUD schreibt nur Änderungen. Partikel laden nur belegte Bereiche hoch. WebAudio-Knoten kommen aus einem Vorrat. |
| **Wenige Materialwechsel** | Jeder Materialwechsel lädt beim Zeichnen alle Uniforms neu. Einfache Bauteile teilen sich über den **Bau-Atlas** (alle Bautexturen als Texturfeld, Farbe/Rauheit je Vertex) EIN Material; alle Figuren teilen sich je Stufe einen Materialsatz, Kreaturen je Art. Kleinkram (Kräuter, Truhen, Runensteine …) fällt jenseits der Detail-Reichweite weg. Laterne und Lichtkugel belegen Plätze im Punktlicht-Pool – die Lichterzahl im Shader ändert sich nie (vorher: zweiter Satz Shader beim Einschalten der Laterne). |
| **Rendern nach Bedarf** | Das Hauptmenü läuft mit 30 Bildern/s. Bei bildschirmfüllenden Fenstern (Inventar, Karte, Heldenbogen …) sind es 5 Bilder/s, bei unsichtbarem Tab keine. Shader werden beim Laden vorkompiliert. |

**Messung:** Produktions-Build, 1280×720, Software-WebGL (SwiftShader) als Stellvertreter für die GPU-Last, gleiche
Szenen, Bildabstand im Median:

| Szene | Hoch vorher → nachher | Mittel vorher → nachher | Niedrig vorher → nachher |
|---|---|---|---|
| Hauptmenü | 3100 → 656 ms (**−79 %**) | 2594 → 572 ms (**−78 %**) | 1190 → 314 ms (**−74 %**) |
| Markt, Mittag | 3109 → 1975 ms (−36 %) | 3053 → 1084 ms (**−64 %**) | 1354 → 523 ms (**−61 %**) |
| Markt, Nacht mit Gewitter | 2985 → 2164 ms (−28 %) | 2483 → 1154 ms (−54 %) | 1307 → 552 ms (−58 %) |
| Wolfsbau (Wald) | 1843 → 1297 ms (−30 %) | 1506 → 726 ms (−52 %) | 712 → 397 ms (−44 %) |
| Taverne abends | 1308 → 990 ms (−24 %) | 1085 → 578 ms (−47 %) | 421 → 328 ms (−22 %) |
| Silberstollen | 1608 → 1245 ms (−23 %) | 1472 → 728 ms (−51 %) | 634 → 530 ms (−16 %) |

| Kennzahl | vorher | nachher |
|---|---:|---:|
| Markt (Hoch): Dreiecke inkl. Schatten | 967 k | 512 k (−47 %) |
| Markt (Hoch): Drawcalls | 340 | 258 |
| Wald (Hoch): Dreiecke | 679 k | 288 k (−58 %) |
| Hauptmenü bereit nach dem Laden | 16,1 s | 11,0 s |
| Spielstart (Niedrig) | 5,4 s | 1,3 s |
| Grafikarbeit bei offenem Inventar | 60 Bilder/s | 5 Bilder/s (−92 %) |

**Verschönerung und Quick Wins** (jeweils alter und neuer Stand im selben Messlauf abwechselnd, 960×540, Summe
aller Spielszenen, Messschwankung etwa ±10 %):

| Schritt | Hoch | Mittel | Niedrig |
|---|---|---|---|
| Verschönerung (Figuren, Kreaturen, Welt) | +8,6 % | +0,7 % | +3,3 % |
| Quick Wins danach (FXAA statt MSAA, vereinfachte Figuren-Materialien, Innenräume) | **−40 %** | −2,5 % | −4 % |

Die Taverne am Abend war nach der Verschönerung der Ausreißer (Hoch +49 %); nach den Quick Wins liegt sie auf Hoch
bei 705 ms statt 1194 ms und auf Mittel bei 558 statt 597 ms. Details stehen in `docs/PRUEFBERICHT.md`.

### Onboard-Grafik: gemessen auf echter Hardware

Gemessen mit dem eingebauten **Leistungstest** (Einstellungen → Grafik) auf einem Laptop mit **Intel Iris
Graphics 5100** (Haswell, 2013; Linux/Mesa, Chrome 152). Feste Zeichenfläche 1920×1080, Stufe „Mittel“ (von der
Automatik gewählt), GPU-Zeit per Zeitmessung der Grafikkarte, CPU-Zeit = Spiel-Aktualisierung + Rendern je Bild:

| Szene | vorher: Bilder/s · GPU · CPU | nachher: Bilder/s · GPU · CPU |
|---|---|---|
| Markt, Mittag | 30,8 · 19,4 ms · 24,3 ms | 31,7 · 18,2 ms · 12,1 ms |
| Markt, Rundblick | 30,6 · 20,6 ms · 18,2 ms | 30,4 · 19,8 ms · 11,0 ms |
| Markt, Nacht mit Gewitter | 29,8 · 22,5 ms · 17,9 ms | 31,1 · 19,2 ms · 12,2 ms |
| Wolfsbau | 38,5 · 14,0 ms · 18,3 ms | 37,7 · 12,8 ms · 12,4 ms |
| Taverne abends | 31,5 · 18,2 ms · 15,3 ms | 33,2 · 15,2 ms · 7,0 ms |
| Silberstollen | 24,8 · 19,2 ms · 28,4 ms | 30,7 · 14,1 ms · 14,2 ms |

- **CPU je Bild −35 … −54 %**, GPU −5 … −27 %. Bei fester 1080p-Auflösung bleibt die Bildrate an der
  30-Bilder/s-Stufe der Bildwiederholung (GPU ≈ 15–20 ms).
- **Wie im Spiel** (dynamische Auflösung an, 1080p-Bildschirm): **46–52 Bilder/s** in Markt, Wald und Taverne
  (Auflösung ×0,5–0,7), Silberstollen 31 Bilder/s. Zum Vergleich bei fester 1080p-Auflösung: vorher im Mittel
  24 Bilder/s (schlechteste Szene 20), nachher 32,5 – vorher bremste dort die CPU, so dass auch eine kleinere
  Auflösung kaum half.
- Drawcalls am Markt 222 → 145, Materialwechsel je Bild 82 → 63, in der Taverne 68 → 33. Shader-Programme beim
  Start 139 → 78 (Laterne/Lichtkugel lösten vorher einen zweiten Satz aus). Nachbearbeitung kostet auf Mittel nur noch ≈ 9 % statt ≈ 30 % der GPU-Zeit.
- Stufe „Niedrig“ (1536×864) auf derselben Hardware: 35–58 Bilder/s.
- Laden bis zum Hauptmenü: 17,7 s → **10,4–12,2 s** (drei Läufe). Die Bautexturen entstehen jetzt in einem
  **Web Worker** parallel zum Weltaufbau (Abschnitt „Start“ 2,7 s → 0,3–0,4 s); Gebäude (4,5–5,3 s) und Natur
  (2,6–2,7 s) werden in Zeitscheiben von 200 ms gebaut, so dass Ladebalken und Animation flüssig bleiben.
- **Bildrate 30 statt ungebremst** (Leistungstest mit `frameLimit: '30'`, dynamische Auflösung an): Markt (Mittag,
  Rundblick, Nacht) und Wolfsbau laufen mit **gleichmäßigen 29,8–30 Bildern/s bei voller 1080p-Auflösung**
  (ungebremst: 43–45 Bilder/s bei ×0,58–0,63 und unruhigem Takt). Taverne 27,9, Silberstollen 26,1 – dort bremst
  die CPU (CPU 13–24 ms je Bild, je nach Lauf). Deshalb wählt „Auto“ auf dieser Hardware die 30.

## Bedienung und Komfort

Seit 3.5 folgt die ganze Oberfläche einer Gestaltung: dunkler Schiefer, helle Schrift, keine Rahmen und Zierleisten. Ausgewähltes ist ein heller
Balken; Gelb steht für Ziele, Aufträge und besondere Antworten.

| Bereich | Verhalten |
|---|---|
| **Einstieg** | Ein neues Spiel beginnt mit dem Auftrag **„Ankunft in Eichenfurt“**: eine Raute auf Übersichtskarte und Karte führt zu Berthold im Goldenen Krug, das erste Gespräch schließt ihn ab. Danach kennt man Wirt, Aushang, Tagebuch und Karte. |
| **Tipps beim ersten Mal** | Kurze Hinweise genau dann, wenn sie gebraucht werden: Steuerung, erstes Ansprechen, gesperrte Hürde, bemerkt werden, wenig Leben (mit oder ohne Heiltrank), Stufenaufstieg, Fluch, Überladen, Nacht. Jeder einmal je Spielstand, höchstens einer alle 14 s, abschaltbar („Tipps anzeigen“). |
| **Einblendungen** | Auftragskarten und Ortsbanner teilen sich eine Warteschlange – nie mehr übereinander; ein Ortsbanner, das länger als 7 s warten müsste, entfällt. „Du wurdest bemerkt!“ hat eine eigene Zeile am oberen Rand. Meldungen stehen links unten über der Lebensanzeige; höchstens vier gleichzeitig. Während eines Gesprächs oder offener Fenster warten Auftragskarten und erscheinen danach (sie lägen sonst über der sprechenden Figur); Meldungen stehen im Gespräch oben links. |
| **Spielfigur bei naher Kamera** | Zieht eine Wand oder Decke die Kamera heran (Innenräume, Gruft, Stollen), wird die eigene Figur gleichmäßig durchscheinend statt die halbe Sicht zu verdecken (ab 1,9 m; beim selbst gewählten kleinsten Abstand von 1,4 m bleibt sie sichtbar). Die Materialien dafür werden beim Betreten vorab übersetzt. |
| **Fenster** | Inventar, Held, Tagebuch und Karte liegen nebeneinander und lassen sich in der Kopfzeile oder mit ihren Tasten wechseln, ohne das Fenster zu schließen. Inventar und Held zeigen die eigene Figur freigestellt; das Bild entsteht einmal je Änderung der Ausrüstung, nicht laufend. |
| **Gespräche** | Links Name und Text, rechts die Antworten mit Ziffern, ohne Kasten auf einem Verlauf am unteren Rand. Etiketten wie „Überreden“ stehen vor der Antwort, „Handel“ oder „Auftrag“ dahinter. **V** zeigt, was bisher gesagt wurde. |
| **Übersichtskarte** | Runder Kartenausschnitt oben rechts, Blickrichtung oben: Dächer, Nordmarke, das Ziel des verfolgten Auftrags als Raute (am Rand, wenn es außerhalb der Sichtweite von 42 m liegt). Klick öffnet die große Karte; abschaltbar unter Einstellungen → Anzeige. Darunter steht der verfolgte Auftrag mit der Entfernung zum Ziel. In Gesprächen und Fenstern blendet die ganze Anzeige aus. |
| **Kompass** | Seit 3.5 von Anfang an ausgeschaltet, einschaltbar unter Einstellungen → Anzeige: Himmelsrichtungen und Ziele als Streifen am oberen Rand. Beim Blick auf das Ziel stehen darunter Name und Entfernung. Entdeckte Orte nur im Umkreis von 90 m, höchstens die drei nächsten, keiner in Richtung des Ziels. |
| **Karte** | Anlaufstellen (Taverne, Laden, Schmiede, Kräuterstube, Tempel, Rathaus, Mühle) sind immer beschriftet. Statt zwölf Zeilen „Unentdeckter Ort“ steht „Noch 12 Orte unentdeckt“. Die Ansicht bleibt auf der Karte (kein leerer Rand). |
| **Lebensanzeige und Leiste** | Links unten ein Balken für das Leben mit Zahl; Ausdauer und laufende Wirkungen erscheinen nur, wenn sie eine Rolle spielen, Gold nur kurz bei Änderung. Die Leiste zeigt ausschließlich, was sich benutzen lässt; spätere Fähigkeiten stehen im Fenster „Held“. |
| **Heldenerschaffung** | Eine Reihe von Schritten: Volk, Aussehen, Klasse, Hintergrund, bei Menschen Talent, Überblick. Immer nur ein Hauptknopf: „Weiter“, im Überblick „Abenteuer beginnen“. Ein Punkt am Schritt zeigt, dass dort noch etwas fehlt. |
| **Spielstände** | Jeder Platz zeigt ein kleines Bild der Szene beim Speichern sowie Figur, Stufe, Ort und Spielzeit. Das Bild liegt getrennt vom Spielstand (Prüfsumme und Export bleiben unverändert) und wird mit ihm gelöscht. |
| **Handel** | Eine Liste mit den Reitern „Kaufen“ und „Verkaufen“, daneben der gewählte Gegenstand mit Menge, Preis und dem Gold, das danach bleibt. |
| **Einstellungen** | Neu: **Oberflächengröße** (85–130 %, zusätzlich zur automatischen Anpassung an den Bildschirm), **Tipps anzeigen**, **Blitze abschwächen** (Gewitter hellen nur noch schwach auf, Donner bleibt), **Rennen umschalten** (Umschalt einmal drücken statt halten). |

## Stabilität und Pflichtmechaniken (Best Practices für Browserspiele)

| Mechanik | Verhalten |
|---|---|
| **Bildratenbegrenzung** | Einstellung „Bildrate“ (Grafik): *Auto* (Standard), 30, 60, Frei. *Auto* begrenzt auf 60 (auch an 120/144-Hz-Bildschirmen) und schaltet auf **gleichmäßige 30**, wenn der Rechner 8 s am Stück keine 48 Bilder/s schafft – stabile 30 wirken an 60-Hz-Bildschirmen ruhiger als zwischen 16,7 und 33,3 ms springende Bildabstände, und die dynamische Auflösung gewinnt Reserve für ein schärferes Bild (auf der Iris 5100: volle 1080p statt ×0,6). Zurück auf 60 nach 20 s klarer Reserve (CPU und GPU unter 11 ms); wer zweimal kurz hintereinander zurückfällt, bleibt bei 30. **Akkubetrieb** (Battery Status API) begrenzt *Auto* auf 30. Die FPS-Anzeige zeigt die Grenze mit („30 / 30 FPS“). |
| **Grafikkontext-Verlust** | Treiber-Neustart, Wechsel der Grafikkarte, Ruhezustand: Das Spiel sichert sofort, zeigt „Die Grafik wird wiederhergestellt …“, baut nach der Rückkehr Shader und Zeitmessung neu auf und läuft weiter. Kommt der Kontext nach 8 s nicht zurück, bietet es „Neu laden“ an (Spielstand ist gesichert). |
| **Sicherer Start** | Bricht ein Start beim Laden ab (Absturz des Tabs, Treiber, Speicher) oder endet das Spiel in den ersten drei Minuten unerwartet, startet es beim nächsten Mal eine Stufe niedriger, ohne MSAA, mit dynamischer Auflösung – und sagt das. Reguläres Schließen, Neuladen und vom Browser verworfene Hintergrund-Tabs zählen nicht. |
| **Sichern beim Verlassen** | Tab wechseln, minimieren oder schließen speichert sofort automatisch (vorher: alle 3 Minuten) – auf Mobilgeräten ist das der letzte verlässliche Zeitpunkt. |
| **Pause bei Fensterwechsel** | Einstellung (Steuerung, Standard an): öffnet das Pausenmenü, sobald das Fenster den Fokus verliert. Unsichtbare Tabs zeichnen nicht, Klang ruht. |
| **Nur ein spielender Tab** | Öffnet man das Spiel in einem zweiten Tab und spielt dort, sichert der erste Tab seinen Stand und ruht mit dem Hinweis „In einem anderen Tab geöffnet“ – zwei Tabs können sich die Spielstände nicht mehr gegenseitig überschreiben. |
| **Shader vorwärmen** | Beim Wechsel der Grafikstufe und nach der Wiederherstellung werden die Shader übersetzt, bevor das nächste Bild gezeichnet wird – kein Ruckler beim ersten Blick auf neue Materialien. |
| **Spielstände schützen** | Nach dem ersten Speichern erbittet das Spiel dauerhaften Speicher (`navigator.storage.persist`), damit der Browser Spielstände bei Platzmangel nicht löscht. Spielstände lassen sich als Datei exportieren und importieren. |
| **Fehler nicht verschweigen** | Ein Fehler in der Spiel-Aktualisierung hält das Spiel nicht an; einmal je Minute erscheint ein Hinweis, statt stumm weiterzulaufen. |

---

## Projektstruktur

```
src/
  config.ts              zentrale Werte (Startgold, Zeit, Tempo, hero: EP-Tabelle, Leben, Schutz, Schleichen …)
  main.ts / game.ts      Einstieg und Spielablauf (Modi, Schleife, Interaktionen, Hürden, Gefahren, Speichern)
  launchGuard.ts         sicherer Start nach unerwartetem Ende      instanceGuard.ts   nur ein spielender Tab
  data/                  Inhalte mit stabilen IDs
    hero/                Klassen, Hintergründe, Volkswerte, Talente, Fähigkeiten, Kreaturen
    dialogs/             Dialogbäume (inkl. hurdles.ts: Talent-/Wert-Bedingungen)
    world/eichenfurt/    Außenwelt, Innenräume, Silberstollen (mine.ts), Gruppen, Fallen, Welt-Aktionen
    races items merchants npcs quests questMarkers barks
  rules/                 reine Heldenregeln: hero (Werte, Stufen), requirements (Hürden), groups (Gefahren)
  systems/               reine Spiellogik: inventory trade quests dialog conditions save time newgame …
                         hints (Tipps beim ersten Mal), hudLogic (Kompass, Ausblenden der Figur)
  world/                 Höhenfeld, Kollision, Navigation, Dungeon-Raster (rein)
  engine/                Darstellung & Laufzeit (three.js)
    creatures/           Wahrnehmung, Verfolgen, Berührung, Lösen von Gruppen
    abilities/           Fähigkeiten: Wirkung, Abklingzeit, Effekte
    ambient/             Wetter, Tierleben, Zurufe
    quality.ts           Qualitätsprofile: alle Grafikbudgets je Stufe
    post/ perf/          Nachbearbeitung (HDR, Bloom, FXAA), Messsonde, GPU-Erkennung, Bildratenbegrenzung, Leistungstest
    dialogCamera.ts      filmische Gesprächskamera (DialogDirector)
    animals/             Pferd, Schaf, Huhn, Fuchs: geformte Haut über einem Skelett, Gang, Grasen, Fell
    character/ builders/ nature/ monsters/ fx/ …
  ui/                    Bedienoberfläche (DOM/CSS); Vertrag in ui/api.ts; css/: base (Farben, Schrift, Bausteine),
                         game (Anzeige, Gespräch), windows (Fenster), start (Menü, Erschaffung)
tests/                   Vitest-Suites        e2e/   Browser-Test (Playwright)
dev/                     Testseiten (Figuren, Gebäude, Kreaturen, Dialogkamera, Natur, UI …)
docs/UEBERGABE.md        Übergabe: Betrieb, Veröffentlichen, gespeicherte Daten, Aufbau, Prüfstand, offene Punkte, nächste Schritte
CHANGELOG.md             Versionsgeschichte 1.0 → 3.0
docs/FAHRPLAN.md         Aufwertung zum Zielbild: Entscheidungen, Erledigtes, nächste Schritte
docs/ERWEITERN.md        Anleitung zum Erweitern (Klassen, Völker, Kreaturen, Hürden, Dungeons, Quests, Tipps …)
docs/PRUEFBERICHT.md     durchgeführte Prüfungen und Ergebnisse
docs/SPEC_WELT.md        Bauplan des Heldensystems aus der Entstehung (Regeln und Werte)
docs/SPEC_INTERN.md      Schnittstellen-Bauplan aus der Entstehung (maßgeblich ist heute der Code)
```

---

## Annahmen und Entscheidungen

- **Kein Kampf, keine Würfel.** Auf deinen Wunsch hin vermittelt das Spiel nur den Fantasy-Rollenspiel-Vibe.
  Kreaturen sind Gefahren, die man umgeht, vertreibt, besänftigt, bannt oder überredet. Alle Ergebnisse sind
  vorhersehbar und folgen aus Volk, Klasse, Hintergrund, Werten und Ausrüstung.
- **Schlanke Werte:** Leben, Kraft, Geschick und Magie, dazu Talente als Ja/Nein. Es gibt keine Punkteverteilung und
  keine Modifikatoren.
- **Zeit:** Eine Echtzeitsekunde entspricht einer Spielminute. In Menüs und Gesprächen steht die Zeit still.
- **Prozedurale Kunst:** Alle Modelle entstehen aus Code (seit 3.0 Köpfe und Tiere als geformte Flächen, Haare aus
  Strähnen, Laub aus Blattkarten, Berge aus einem erodierten Höhenfeld), alle Texturen sind Canvas-Zeichnungen,
  alle Klänge entstehen per WebAudio-Synthese.
- **Einstellungen** werden getrennt vom Spielstand gespeichert: Gefahr, Texttempo, filmische Gespräche, Lautstärken,
  Grafik (Automatisch/Niedrig/Mittel/Hoch/Ultra), Auflösung, dynamische Auflösung, Kantenglättung (FXAA oder MSAA),
  Umgebungsverdeckung, Tastenbelegung,
  Bildrate, Sichtfeld, Mausempfindlichkeit, Maus-Y, Pause bei Fensterwechsel, Rennen umschalten, Oberflächengröße,
  Tipps, Blitze abschwächen, Kompass, Übersichtskarte und FPS-Anzeige. Wandschmuck und Lichtflecken in Innenräumen sowie die
  Texturgröße richten sich nach der Qualitätsstufe beim Betreten bzw. beim Start.

## Bekannte Einschränkungen

- Version 3.0 braucht mehr Grafikleistung als 2.24 (Software-Rendering, „Hoch“: Markt +21 %, Wald +118 %; „Niedrig“
  +4 … +42 %) und startet rund zwei bis drei Sekunden später. Auf einer RTX 5060 Ti braucht 3.4 in 1440p höchstens
  4,2 ms je Bild auf „Hoch“ und 4,9 ms auf „Ultra“ (im Gespräch im
  Freien bis 7,1 ms); die Tabellen unter „Leistung“ stammen aus Version 2.x.
- Echte Hardware wurde bisher auf einer RTX 5060 Ti (3.4) und einer Onboard-Grafik gemessen (Intel Iris 5100, 2.1); sonst
  Software-Rendering. Auf schwachen Geräten wählt „Automatisch“ eine niedrigere Stufe. Browser ohne
  `WEBGL_multi_draw` (vermutlich Firefox) zeichnen die statischen Zellen einzeln: etwas mehr Drawcalls, die
  Dreiecksersparnis bleibt.
- Auf schwachen Zweikern-CPUs bleiben Silberstollen und Taverne CPU-gebunden (≈ 26–35 Bilder/s, je nach Grundlast
  der Maschine). Nächster Hebel wären Kreaturen in einem Zeichenaufruf statt vier bis fünf (Fell-, Chitin- und
  Knochentexturen in einem Texturfeld wie beim Bau-Atlas).
- Detailstufen sind auf „Hoch“ kaum sichtbar. Im Hauptmenü-Überflug fehlen ferne Fensterrahmen, ab 45 m wirken
  Eichen etwas einfacher.
- Bewohner und Kreaturen weichen beweglichen Hindernissen nur einfach aus.
- In sehr kleinen Fenstern (etwa 960×540) verdeckt das Gesprächsfenster die sprechende Figur teilweise.
- Controller werden unterstützt (Standardbelegung, siehe Hilfe im Spiel); Touch-Bedienung gibt es noch nicht. Die Tastenbelegung ist frei wählbar; Tasten nutzen die Position
  auf der Tastatur. In Firefox und Safari kennt das Spiel das Tastaturlayout nicht – auf QWERTZ stehen dort bei Y und
  Z die vertauschten Buchstaben auf den Tastenbildern, die Tasten selbst stimmen.
- Die Figuren sind stilisiert: Mimik über einfache Gesichtszüge; lange Roben folgen den Beinen, statt frei zu fallen.
- Alle automatischen Browser-Tests liefen in Chromium; **Firefox und Safari sind ungetestet**.
- Spielstände liegen im Browser-Speicher (dauerhafter Speicher wird erbeten, Firefox fragt dafür einmal nach). Zur
  Sicherung die Exportfunktion nutzen.

## Lizenzen

Quellcode: für dieses Projekt erstellt. Schriften **Bricolage Grotesque** (`src/ui/fonts/`, Lizenztext dort) und **Alegreya**
(über `@fontsource`), beide SIL Open Font License. **three.js** (MIT).
