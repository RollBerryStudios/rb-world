# Fahrplan: RollBerry World auf AAA-Anmutung heben

Stand: 26. Dezember 2026, Grundlage ist 3.3.0. **Etappen 1 und 2 sind erledigt und stecken in 3.4.0. Ab Etappe 3 ist nichts
freigegeben:** Vorher braucht es die Entscheidung über Weg A, B oder C. 3.5.0 ist außerhalb dieses Plans entstanden: Philip hat die
Oberfläche als ungenügend bewertet, sie ist neu gebaut. Die Nummern der Etappen 3 bis 5 rücken deshalb um eins weiter.

## Kurzfassung

1. **Die Grafikkarte langweilt sich.** „Hoch“ braucht auf der RTX 5060 Ti in 1440p höchstens 3,8 ms je Bild. Für 60 Bilder/s
   stehen 16,7 ms zur Verfügung. Der wichtigste offene Punkt aus `FAHRPLAN.md` ist damit für diese Karte beantwortet.
2. **Der größte Hebel ist Licht und Material, nicht mehr Geometrie.** Nichts im Spiel spiegelt seine Umgebung, und Gebäude,
   Möbel und Böden haben je Material nur einen festen Glanzwert. Deshalb wirken Metall, Holz und Stein ähnlich.
3. **Der zweite Hebel sind Gesichter.** In Gesprächen sind sie bildfüllend und derzeit das schwächste Element.
4. **Blender lohnt sich, verlangt aber eine Entscheidung** über die Festlegung „keine externen Assets“ (siehe unten).
5. **Erst ein Schaustück, dann die Fläche:** der Goldene Krug mit Berthold, komplett fertig bis zum Klang. Danach wird entschieden, ob
   und wie ausgerollt wird.

**Was „AAA“ hier heißen kann:** Bildqualität, Licht, Gesichter und Klang eines hochwertigen, stilisierten Spiels in einem kleinen,
dichten Tal. Nicht erreichbar sind Umfang, Schauspielaufnahmen und fotorealistische Menschen einer Produktion mit Hunderten
Beteiligten. Der stilisierte Look bleibt deshalb und wird veredelt.

## Messung auf echter Hardware

Eingebauter Leistungstest, Einzeldatei 3.3.0, RTX 5060 Ti (8 GB), Ryzen 7 8700F, Chromium 147 ohne Fenster, Direct3D 11,
Bildratenbegrenzung und dynamische Auflösung aus. Ein Durchlauf, keine Konsolenfehler, keine Netzwerkanfrage.

| Szene | Hoch 1080p: Bilder/s · GPU | Hoch 1440p: Bilder/s · GPU | Mittel 1080p: GPU | Niedrig: GPU |
|---|---|---|---|---|
| Markt, Mittag | 278 · 3,5 ms | 263 · 3,8 ms | 2,9 ms | 1,6 ms |
| Markt, Rundblick | 286 · 3,2 ms | 278 · 3,5 ms | 2,4 ms | 1,2 ms |
| Markt, Nacht mit Gewitter | 303 · 3,2 ms | 278 · 3,6 ms | 2,8 ms | 1,4 ms |
| Wolfsbau | 357 · 2,2 ms | 345 · 2,8 ms | 1,5 ms | 0,7 ms |
| Taverne, abends | 556 · 1,7 ms | 500 · 2,0 ms | 1,4 ms | 0,7 ms |
| Silberstollen | 323 · 2,9 ms | 303 · 3,0 ms | 2,5 ms | 2,3 ms |

Die CPU braucht auf „Hoch“ 1,6 bis 3,5 ms je Bild. **Nicht gemessen:** schwächere Grafikkarten, 4K, Firefox, Safari, ein normales
Browserfenster und lange Spielzeit.

**Folgerung:** Die neuen Effekte kommen in eine vierte Stufe **„Ultra“** mit einem Budget von 11 ms GPU-Zeit in 1440p auf dieser
Karte. „Hoch“, „Mittel“ und „Niedrig“ behalten ihre Kosten.

## Bestandsaufnahme

Bild: `docs/bilder/aaa_ausgangslage_330.jpg` (oben: Gespräch mit Berthold, Alte Warte; unten: Marktrand, Taverne).

**Stark, bleibt so:** Dorfaufbau, Fachwerk und Dächer, Mauerwerk, Stimmung im Stollen, 1226 Tests,
Messwerkzeuge.

| Schwäche | Beleg | Etappe |
|---|---|---|
| **Behoben in 3.4:** Runensteine an der Alten Warte pechschwarz | nur in Chromium 147 und 151 (Fassungen von Playwright), nicht in Chrome 159, Edge 159 und Firefox 153: Beim Spiegeln der Texturen kam dort eine leere Fläche zurück | 1 |
| **Behoben in 3.4:** Gesichter überstrahlen in Innenräumen | Berthold (12 und 20 Uhr) und Aldric deutlich, Thorgrim leicht. Das Gesichtslicht kam zum vorhandenen Lampenlicht hinzu, ohne es zu berücksichtigen (`faceLight.ts`) | 1 |
| **Behoben in 3.4:** helle Lichtschlitze im Regal hinter Berthold | die Wand schien zwischen den Brettern der Rückwand durch | 1 |
| **Erledigt in 3.4:** Metall, Holz und Stein wirken ähnlich | Stand 3.3: keine Umgebungskarte im Quelltext; Gebäude und Möbel ohne Normal- und Rauheitskarten, nur Relief über `bumpMap` und ein fester Glanzwert. Figuren haben schon eigene Effekte für Haut, Haar und Stoff (`character/materials.ts`), aber ebenfalls keine Spiegelung | 2 |
| Licht ist flach | außen eine Sonne und ein Himmelslicht; kein Licht, das von Wänden und Boden zurückkommt | 2, 3 |
| **Erledigt in 3.4:** Boden und Wiese unscharf, Übergang zum Pflaster wie Nebel | Marktrand | 2 |
| Gesichter: schmale Köpfe, dünne Hälse, glatte Haut, kaum Mimik | sechs Gespräche angesehen | 3, 4 |
| Kleidung wie aufgeblasen, Roben starr | Taverne; `PLAN_ROBEN.md` | 4 |
| Bewegung rein berechnet, ohne gespielte Bewegungen | `animator.ts` | 5 |
| Klang vollständig synthetisch | `audio.ts`; nicht angehört | 3, 6 |

## Was die drei Artikel hergeben

Alle drei handeln von **Videos**, nicht von Spielen. Ihre Setups werden nicht übernommen, einzelne Arbeitsregeln schon.

| Quelle | Für das Spiel brauchbar | Nicht brauchbar |
|---|---|---|
| wood: „Motion Design Studio“ | Prüfer, der nicht gebaut hat; erst Standbilder, dann Bewegung; Zahlen statt Adjektive; Modelle aus vier Ansichten prüfen; Brennweiten 35/50/85 mm; Führungslicht, Aufhellung 1/6, Kantenlicht; Blick vor Körper, Ausholen und Nachschwingen, Füße rutschen nicht | `film.html`, `render.py`, `score.py` (nur für Filme, Klang wieder synthetisch) |
| unicode: Remotion | Trailer und Clips in Etappe 7, sechs Prüfbilder vor jedem Export | alles andere |
| kanesy: 20 Repos | Blender; three.js ist schon drin; Remotion oder HyperFrames für den Trailer | siehe unten |

- **TRELLIS.2** (Bild zu 3D): Laut Modellkarte mindestens 24 GB Grafikspeicher und nur unter Linux getestet. Hier sind es 8 GB.
  Dazu kommen gesonderte Lizenzen einzelner Bausteine.
- **Blender MCP von ahujasid:** nicht zusätzlich installieren. Hier läuft bereits das offizielle Add-on von Blender Lab.
- **Voicebox:** nur mit Einwilligung der Person, deren Stimme geklont wird.
- **LivePortrait, Animated Drawings, OpenToonz, Manim, GSAP, Anime.js, Motion:** kein Nutzen für dieses Spiel.

## Stand von Blender und MCP

| Punkt | Stand |
|---|---|
| Blender | 5.3.1 unter `D:\Program Files\Blender Foundation\Blender 5.3\` |
| Rendern und Backen auf der Grafikkarte | OptiX erkannt und benutzt |
| MCP-Add-on in Blender | aktiv, Autostart an; Blender lief bei der Prüfung und wartete auf `localhost:9876` |
| Gegenstück in Claude Code | **fehlt:** kein Blender-Server eingetragen, Claude kann Blender noch nicht live steuern |
| Steuerung per Skript ohne MCP | **funktioniert,** siehe Probe |

**Probe vom 26. Dezember:** Fels per Skript geformt (786 432 Dreiecke), auf 3072 Dreiecke vereinfacht, Relief als Normalkarte
gebacken, als GLB ausgegeben: 4,6 Sekunden, 113 KB. Im Kontrollbild ist das Relief klar zu sehen.

**Arbeitsweise:** Gebaut wird per Skript (`blender/*.py`, im Repo, jederzeit wiederholbar). MCP dient zum gemeinsamen Ansehen und
Nachstellen in der offenen Szene. Es ist bequem, aber keine Voraussetzung. Über MCP läuft erzeugter Code ungeschützt in Blender,
deshalb dort nur Kopien öffnen.

## Die Entscheidung vorab: Assets

Am 10. November wurde festgelegt: alles entsteht im Browser, keine externen Dateien, das Spiel bleibt eine Datei. Modelle aus Blender
widersprechen dem ersten Teil.

| Weg | Folge |
|---|---|
| **A: eingebettet (Empfehlung)** | Eigene Modelle und gebackenes Licht aus Blender, in die Einzeldatei eingebettet. Weiter ein Doppelklick, kein Netz. Die Datei wächst von 4,3 MB auf höchstens 60 MB (Zielwert). |
| B: rein im Browser erzeugt | Etappen 1, 2 und 5 gehen vollständig. Gesichter und Raumlicht bleiben deutlich hinter dem Ziel. |
| C: eigene Dateien neben dem Spiel | Größte Freiheit, aber keine Einzeldatei mehr. |

Nachgemessen am 26. Dezember mit 3.5.0 (installiertes Chrome, per Doppelklick-Adresse `file://`): Mit 59 MB Füllmaterial in der
Einzeldatei steht das Hauptmenü nach 6,2 bis 6,3 s, ohne nach 6,1 s (erster Kaltstart 8,5 s). 42 MiB auf einmal auszupacken kostet rund 2 s
zusätzlich und müsste nach und nach geschehen. Das Verarbeiten echter Modelle ist darin nicht enthalten. Bei C sperrt Chrome das
Nachladen von Dateien neben dem Spiel („Failed to fetch“): Es bräuchte einen kleinen Server oder ein Installationspaket.

Bei A bleiben Völker, Heldenerschaffung und Gelände zunächst im Browser erzeugt. Ersetzt wird nur, was sichtbar besser wird.

## Etappen

Eine „Runde“ entspricht einer Version. Laut Git lagen 3.0, 3.1 und 3.2 je etwa 3 bis 7 Stunden auseinander. Die Angaben sind
Schätzungen.

### Etappe 1 – Fehler und Messlatte (erledigt, ausgeliefert mit 3.4.0)

- Runensteine, überstrahlte Gesichter und Lichtschlitze beheben, je mit Test.
- Messwerkzeuge auf die echte Grafikkarte umstellen (`grafik_3x/lib.mjs` erzwingt bisher Software-Rendering).
- Zwölf feste Referenzbilder: sechs Orte, vier Gesprächsgesichter, zwei Nachtszenen. Sie sind der Maßstab jeder weiteren Etappe.

**Fertig, wenn** kein Referenzbild einen Fehler zeigt und die Messung im Prüfbericht steht.

### Etappe 2 – Licht und Material (erledigt mit 3.4.0, ohne Blender)

- Umgebungsspiegelung aus dem eigenen Himmel, je Innenraum eine eigene.
- Normal- und Rauheitskarten für Stein, Holz, Putz, Leder und Metall, weiterhin im Browser erzeugt.
- Die vorhandenen Effekte für Haut, Haar und Stoff auf das neue Licht abstimmen; Augen spiegeln die Umgebung.
- Stufe „Ultra“: feinere Schatten nah an der Figur, zurückgeworfenes Licht, Dunst und Lichtstrahlen, ruhigere Kanten über mehrere
  Bilder.
- Wiese und Boden: schärfere Nahtextur, echter Übergang zum Pflaster.
- three.js bleibt auf 0.187. Version 0.188 ändert Umgebungslicht und Verdeckung und braucht eine eigene Runde mit Bildvergleich. Ein
  Wechsel auf WebGPU lohnt jetzt nicht: 15 eigene Shader-Materialien und 20 Eingriffe in Standardmaterialien wären neu zu schreiben.

**Fertig, wenn** Metall, Stoff, Haut und Holz in den Referenzbildern ohne Farbe unterscheidbar sind und „Ultra“ unter 11 ms bleibt.

### Etappe 3 – Schaustück „Der Goldene Krug“ (3.6, 2–3 Runden, braucht Weg A)

Ein Raum, ein Gesicht, alles fertig:

- Blender-Strecke: Skript → Kontrollbilder aus vier Ansichten → GLB → Einbettung → Ladetest.
- Schankraum mit gebackenem Licht für Tag und Abend, Kaminfeuer weiter live. Theke, Regal, Krüge und Möbel aus Blender.
- Berthold neu: modellierter Kopf, gebackene Poren und Falten, Mundformen für Sprache, Brauen und Lider.
- Gesprächskamera und Licht nach festen Regeln (85 mm, Führungslicht, Aufhellung, Kantenlicht).
- Echte Aufnahmen für Taverne, Kamin, Schritte und Musik.

**Danach Halt.** Vergleich alt gegen neu, Messung, Dateigröße. Philip entscheidet: ausrollen, nachbessern oder abbrechen.

### Etappe 4 – Figuren (3.7 bis 3.9, 3–5 Runden, größtes Risiko)

- Zuerst die sieben Gefährten, dann die übrigen 23 Bewohner (Berthold ist dann fertig). Skelett und Griffe aus 3.3 bleiben.
- Kleidung mit Schnitt und Falten statt Wölbung; Roben nach `PLAN_ROBEN.md`.
- Die Heldenerschaffung (zehn Völker, frei formbar) kommt zuletzt. Bis dahin darf der eigene Held nicht sichtbar schlechter aussehen als
  sein Gegenüber; sonst wird sie vorgezogen.

### Etappe 5 – Bewegung (3.10, 2 Runden)

- Gespielte Bewegungen für Gehen, Laufen, Sitzen, Reden und Arbeiten, überblendet mit der vorhandenen Berechnung.
- Regeln als Tests: Füße rutschen nicht, Blick geht dem Kopf voraus, jede Aktion schwingt nach.
- Von Hand gesetzte Bewegungen reichen für Gesten. Für Gang und Körpersprache sind Aufnahmen besser; Quelle und Lizenz vorher klären.

### Etappe 6 – Welt und Klang ausrollen (4.0, 3–4 Runden)

- Restliche Innenräume, Markt, Alte Warte, Lager und Stollen auf den Stand des Schaustücks.
- Umgebung und Musik je Ort, Raumhall, Schritte je Untergrund. Den Klang beurteilt Philip, Claude kann nicht hören.

### Etappe 7 – Trailer und Veröffentlichung (1 Runde)

- Kamerafahrten aus dem laufenden Spiel, Schnitt mit Remotion oder HyperFrames. Hier passen die Artikel.
- Prüfung in Firefox und Safari, mit Controller und auf einer schwächeren Grafikkarte.

## Regeln für jede Etappe

1. Erst Standbilder zeigen, dann Bewegung, dann Einbau.
2. Ein zweiter Agent prüft, der nichts gebaut hat: Bilder zuerst, Quelltext erst danach.
3. Jedes neue Modell einzeln von vorn, hinten und den Seiten ansehen.
4. Alt und neu im selben Lauf messen, auf der echten Grafikkarte.
5. Was schwächer ist als vorher, fliegt raus, auch wenn es Arbeit gekostet hat.

## Was von Philip gebraucht wird

| Punkt | Wann |
|---|---|
| Entscheidung über Weg A, B oder C | vor Etappe 3; Etappen 1 und 2 gehen in jedem Fall |
| Herkunft und Rechte der Umgebungsklänge und der Musikschleifen in `D:\dynamicdungeons` (17 und 25 Dateien, zusammen rund 51 MB; es passt nur eine Auswahl hinein) | vor Etappe 3 |
| Blender-Connector in der Claude-App hinzufügen, falls die Live-Steuerung gewünscht ist | wann es passt |
| Ohren: Klang abnehmen | Etappen 3 und 6 |
