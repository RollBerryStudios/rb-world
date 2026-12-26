# Pausiert: Lange Roben und Kleider als Stoff (geplant als 3.4.0)

Stand: 26. Dezember 2026. **Angehalten nach der Bestandsaufnahme. Am Quelltext ist dafür noch nichts geändert;** ausgeliefert
und aktuell ist 3.3.0. Dieses Blatt hält Befund, Lösungsweg und Abnahme fest, damit die Arbeit ohne neue Analyse weitergehen
kann. Der Lösungsweg ist ein Entwurf und noch nicht erprobt.

## Worum es geht

Betroffen sind fünf Kleidungsstücke: Gelehrtenrobe, Tempelgewand, Ratsherrenmantel, grünes und blaues Kleid. Zehn Figuren in
`src/data/npcs.ts` tragen eines davon, dazu eine Klasse in ihrer Startausrüstung (`src/data/hero/classes.ts`).

Bild: `docs/bilder/roben_ausgangslage_330.jpg` (Zeilen: Robe gehend, Robe laufend, grünes Kleid gehend, blaues Kleid laufend,
Tempelgewand sitzend).

| Befund in 3.3.0 | Wann |
|---|---|
| Stiefel und Schaft stechen seitlich durch den Rock | Gehen und Laufen, bei jedem großen Schritt |
| Vorn klafft unter dem Gürtel ein Loch, man sieht das Futter | Laufen, wenn das Knie hochkommt |
| Der Saum reißt mit dem Schienbein nach hinten hoch und wird spitz | Laufen |
| Die Schürze des Kleids faltet sich in den Schoß | Laufen |
| Sitzen sieht brauchbar aus und soll so bleiben | – |

**Ursache:** `skirtSkin` (`src/engine/character/body_section.ts`) bindet den Rock direkt an Ober- und Unterschenkel, links und
rechts nach der seitlichen Lage gemischt. Zwischen zwei weit auseinanderstehenden Beinen wird die Fläche dadurch schmaler als
die Beine selbst.

## Lösungsweg (Entwurf)

Die Stoffsimulation aus 3.3 (`swing.ts`) bekommt eine vierte Art `skirt`. Kurze Röcke, Schöße und Kettenhemden bleiben, wie sie sind;
umgestellt wird nur, was deutlich unter das Knie reicht (gleiche Bedingung wie `hidden` in `buildLegs`).

1. **Netz rundum geschlossen:** etwa 14 Spalten × 4 Reihen vom Gürtel bis zum Saum, Reihe 0 fest am Becken. `swing.ts` kennt
   bisher nur offene Bahnen; Querfäden, Schrägen, Knotenrahmen und `swingSkin` müssen am Ende auf Spalte 0 umlaufen.
2. **Bindung:** `skirtSkin` braucht zusätzlich z, um aus der Lage den Winkel und damit die Spalte zu bestimmen. Alle Aufrufer
   (Rock, Borte, Futter, Schürze, Stola, Vorderborte, Kordel) haben den Punkt schon. So bleiben alle Lagen beieinander.
3. **Beine von innen:** je Höhe die gemeinsame Hülle beider Beine samt Stiefeln und Fuß bestimmen (Stützwerte in etwa
   16 Richtungen auf etwa 14 Höhen, einmal je Bild). Jeder Knoten, der darin liegt, wird entlang der Außenrichtung seiner Spalte
   hinausgeschoben, nie zur nächstgelegenen Seite. Das ist einseitig und kann nicht umschlagen – dieselbe Lehre wie beim
   Drachenschwanz in 3.3.
4. **Weite:** Falten dürfen aufgehen, also Querfäden zum Saum hin deutlich dehnbar, Längsfäden nicht. Reicht der Stoff nicht, rutscht
   der Saum hoch, statt dass der Stiefel durchsticht.
5. **Sitzen und Liegen:** sind beide Oberschenkel angehoben, folgt die Ruhelage wieder den Beinen wie heute, und nur der Boden
   zählt als Hindernis. `up` in `swing.ts` macht das für liegende Figuren schon.
6. **Umhang über der Robe:** Der Umhang stößt bisher an künstlich verbreiterte Beine (`wide` in `swing_body.ts`). Stattdessen soll er
   an der Hülle des bewegten Rocks anliegen. Der Rock muss dafür vor dem Umhang gerechnet werden.
7. **Knochenzahl:** Das feste Skelett hat 63 Knochen, 81 sind für bewegte Teile frei (`MAX_SWING_BONES`). Robe, Umhang und langes Haar
   zusammen können das überschreiten. Eine Grenze von 196 Knochen passt in eine Knochentextur von 28 × 28 statt 24 × 24.

## Fertig ist es, wenn

- Knoten und Kantenmitten in Gehen, Laufen, Drehen und Anhalten außerhalb der Beine liegen (Test über alle Völker, wie beim Umhang),
- der Rock in Ruhe genau die modellierte Form hat und nach dem Anhalten zur Ruhe kommt,
- Sitzen, Liegen, Knien und Springen im Bild geprüft sind, auch mit Umhang, Schürze, Stola und Schwanz,
- alle bestehenden Tests bestehen, ohne dass eine Grenze gelockert wird,
- die Messung gegen 3.3.0 vorliegt und die Rechenzeit je Figur bekannt ist (Umhang mit langem Haar: rund 0,06 ms).

## So geht es weiter

```bash
# in projekt/rollberry-world
npm ci
npm run dev -- --port 5173
# Bildfolge ansehen
#   http://localhost:5173/dev/motion.html?body=robe_scholar&act=run&times=0,0.09,0.18,0.27&cols=4&angle=1.57
```

Weitere Parameter stehen im Kopf von `dev/motion.ts`. Bögen mit mehreren Zeilen, Messung und Vergleichstabelle:
`arbeitsdokumentation/werkzeuge/grafik_3x/` im Paket. Muster für die Tests: `tests/look_3_3_bewegung.test.ts`.
