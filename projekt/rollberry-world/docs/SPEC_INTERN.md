# Interne Spezifikation – „Die Chroniken von Eichenfurt“

> **Hinweis zur Übergabe (2.1.0):** Dieses Dokument war der Schnittstellenvertrag zwischen den Modulen während der
> Entstehung (Version 1.0). Viele Angaben gelten weiter (Koordinaten, Datenformate, IDs); Leistungsziele, Lichterzahl
> und einige Schnittstellen haben sich seitdem geändert. Maßgeblich ist heute der Code; den aktuellen Stand
> beschreiben README, ERWEITERN, PRUEFBERICHT und UEBERGABE.

Dieses Dokument ist der verbindliche Vertrag zwischen den Modulen. Wer ein Modul baut, hält sich an die
hier genannten Dateipfade, Exporte und Konventionen. **Bestehende Dateien in `src/data/`, `src/world/`,
`src/core/`, `src/config.ts` und `src/engine/types.ts` nicht umbenennen oder Signaturen ändern.**
Ergänzungen sind erlaubt, wenn sie rückwärtskompatibel sind (dann im Abschlussbericht nennen).

## 0. Allgemeines

- Stack: Vite 8, TypeScript 5.9 (strict), three **0.187** (`import * as THREE from 'three'`,
  Addons über `three/addons/...`, z. B. `three/addons/utils/BufferGeometryUtils.js`).
- Keine externen Assets, keine Netzwerkzugriffe. Texturen prozedural (Canvas), Klänge per WebAudio.
- Sprache aller sichtbaren Texte: Deutsch.
- Koordinaten: x = Osten, z = Süden (−z = Norden), y = oben, Meter. Drehung `rot`/`yaw` um Y wie
  `Object3D.rotation.y`: lokale +Z zeigt nach Welt `(sin r, 0, cos r)`.
- Renderer: `THREE.WebGLRenderer`, `outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`,
  Schatten `PCFShadowMap` (Sonne = DirectionalLight). Materialien: `MeshStandardMaterial` / `MeshLambertMaterial`
  bevorzugt; eigene Shader nur mit Fog-Unterstützung.
- Stil: hochwertige, stilisierte Low-/Mid-Poly-Ästhetik: glaubwürdige Proportionen, erkennbare Materialien
  (Putz, Fachwerk, Naturstein, Dachziegel, Stroh, Holzbohlen), harmonische, leicht entsättigte warme Farben.
- Leistung (Ziel: Mittelklasse-Laptop, 60 fps): statische Geometrie pro Material zusammenführen
  (`mergeGeometries`), Vegetation per `InstancedMesh`, Gesamt-Drawcalls im Außenbereich < ~350,
  Dreiecke < ~1,5 Mio. Keine Punktlichter in Buildern erzeugen – stattdessen `LightAnchor` zurückgeben
  (das Spiel verteilt einen Pool von ~8 echten Lichtern).
- Gemeinsame Typen: `src/data/types.ts` (Inhalte), `src/engine/types.ts` (Engine: `BuiltArea`, `Collider`,
  `LightAnchor`, `AnimInput` …), Höhenfeld: `src/world/heightfield.ts` (`createHeightfield(layout)`).
- Region: `src/data/world/eichenfurt/index.ts` exportiert `EICHENFURT: RegionDef` (Gebäude, Props, Truhen,
  Lesbares, Sonderobjekte, Innenräume, Navigationsknoten …). Außenbereichs-ID: `eichenfurt.exterior`,
  Innenräume: `eichenfurt.<interiorId>` (tavern, store, smithy, herbalist, temple, townhall, house_mahlstein, crypt).

## 1. Charaktermodelle (`src/engine/character/`)

Export aus `src/engine/character/index.ts`:

```ts
export class CharacterModel {
  readonly root: THREE.Group;          // Ursprung = zwischen den Fußsohlen; Spiel setzt position & rotation.y
  dims: CharacterDims;                 // siehe engine/types.ts
  constructor(appearance: Appearance, equipment: EquipmentMap, opts?: { castShadow?: boolean });
  setAppearance(a: Appearance): void;  // baut neu
  setEquipment(eq: EquipmentMap): void;// baut neu (sichtbare Ausrüstung!)
  update(dt: number, input: AnimInput): void;
  setHighlight(on: boolean): void;     // dezentes Hervorheben (z. B. emissive Rim) für Interaktion
  /** Weltposition der Laternenflamme, falls Laterne in der Nebenhand, sonst null */
  getLanternWorldPos(target: THREE.Vector3): THREE.Vector3 | null;
  dispose(): void;
}
```

Anforderungen:
- Prozedural aus Primitiven, **als SkinnedMesh** zusammengeführt (jedes Teil starr an einen Knochen gebunden,
  Gewicht 1; Vertex-Farben statt vieler Materialien; max. ~4 Materialgruppen: matt, Metall, Leuchten,
  Schuppen). Ziel ≤ 4 Drawcalls pro Figur, ≤ ~6k Dreiecke.
- Alle 10 Rassen aus `src/data/races.ts` deutlich unterscheidbar: Körperproportionen aus `RaceDef.body`
  (Größe, Beinanteil, Kopfgröße, Breite, Gliedmaßendicke), `heightRange` × `appearance.height`,
  Körpertyp `m`/`f` (Schultern/Hüfte/Brust), `BODY_PRESETS`, `facePresets` (Augengröße/-abstand, Nase,
  Kiefer, Brauen, Wangen, Mundbreite). Merkmale: Ohren (`round|pointed|long|large|small_pointed|none`),
  Bärte (`beardStyle` + Zwerg `beardLength`, `beardRings`), Hauer (Ork `tuskLength`), Hörner
  (Tiefling/Drachengeborener `hornStyle`, `hornColor`), Schwanz (`tailLength`, Drachengeborene immer),
  Schuppen (Drachengeborene: Schnauze `snoutLength`, `bellyColor`, `crest`), große Nase (Gnom `noseSize`,
  Zwerg), Gnom `earSize`, `goggles`, Halbling `barefoot` (Schuhe ausblenden, große Füße), `cheeks`,
  Hochelf `earLength`, `circlet`, Waldelf `facepaint`/`paintColor`, Mensch/Halbelf `freckles`, `scar`,
  Ork `warpaint`, Tiefling `eyeGlow` (emissive Augen). **Jede Option in races.ts muss sichtbar wirken.**
- Frisuren: `bald, short, cropped, long, ponytail, braid, bun, curly, wild, mohawk, topknot, none`.
  Bärte: `none, stubble, short, full, long, braided, forked, goatee, mustache`. Haare unter Helm/Kapuze
  sinnvoll verbergen/kürzen.
- Ausrüstung sichtbar gemäß `ItemDef.visual.kind` (Liste in `src/data/types.ts` bei `VisualSpec`),
  Farben `color/color2/color3`, Länge `length`. Leerer Slot = Grundkleidung (Unterhemd/Unterhose,
  barfuß nur bei Halbling-Option oder ohne Schuhe). Waffen in der rechten Hand, Schild/Laterne/Buch links.
  Umhang mit Knochen und leichtem Nachschwingen. Muss für alle Körpergrößen passen (Gnom bis Drachengeborener).
- Animation prozedural, flüssig, mit Überblendung: idle (Atmen, Gewichtsverlagerung, gelegentliches Umsehen),
  gehen, laufen (Schrittphase aus zurückgelegter Strecke → kein Fußrutschen), springen/fallen, talk (Gesten),
  `work_hammer`, `work_stir`, `work_hoe`, `sweep`, `pray`, `guard`, `fish`, `read`, `drink`
  (= sitzen + gelegentlich Krug heben), `sit` (Becken-Unterseite liegt auf root-y = Sitzfläche),
  `sleep` (liegt auf dem Rücken, Kopf zeigt nach lokal −Z, Rücken auf root-y = Matratzenoberkante), `wander`=idle.
  Für Tätigkeiten mit Werkzeug darf das Modell ein Requisit temporär einblenden, wenn die Hand leer ist
  (z. B. Besen bei `sweep`, Krug bei `drink`).
- `dims` korrekt (Augenhöhe für Kamera, Radius ~0.25–0.45 je nach Breite).
- Dev-Harness: `dev/characters.html` + `dev/characters.ts` (Vite-Mehrseiten nicht nötig – eine zweite HTML-Datei
  im Projektwurzelordner reicht, im Dev-Server unter `/dev/characters.html` erreichbar), zeigt alle 10 Rassen
  (m/f) nebeneinander mit unterschiedlicher Ausrüstung und Animationen. Screenshots per Playwright prüfen.

## 2. Architektur, Requisiten, Innenräume (`src/engine/builders/`)

Exporte aus `src/engine/builders/index.ts`:

```ts
export function createMaterialLibrary(): MaterialLibrary; // prozedurale Canvas-Texturen + Materialien, gecacht
export function buildSettlement(region: RegionDef, hf: Heightfield, mats: MaterialLibrary): BuiltArea;
export function buildInterior(region: RegionDef, areaId: string, mats: MaterialLibrary): BuiltArea;
```

`buildSettlement` erzeugt alles Menschengemachte des Außenbereichs: alle `region.buildings`, alle
`region.props` des Außenbereichs (Typen siehe unten), Brücke & Steg aus `terrain.decks`
(Deckhöhe exakt per `deckHeightAt(hf, id, t)` aus heightfield.ts), Truhen/Aufsammelobjekte/Lesbares/
Sonderobjekte mit `area === 'eichenfurt.exterior'` (als `handles[id]`), Kollisionskörper, Lichtanker
(Laternen `nightOnly`, Fenster nicht als Lichtanker), Rauchanker (Schornsteine), animierbare Außentüren
der begehbaren Gebäude (`doors[buildingId]`).

Gebäude (BuildingDef): stilisiert, aber detailreich: Steinsockel, der bis unter das Gelände reicht
(Gelände ist uneben – Sockeloberkante = max. Geländehöhe unter der Grundfläche + 0.3), Fachwerk
(Ständer, Riegel, Streben) auf Putz, vorkragendes Obergeschoss bei Fachwerk, Fenster mit Rahmen, Läden,
Sprossen, Blumenkästen (`flower_boxes`), Türen mit Rahmen/Beschlägen, Satteldach/Walmdach/Strohdach mit
Überstand, Firstbalken, Dachziegeltextur, Schornsteine (`chimneys`, lokale Koordinaten), Anbauten
(`annexes`), Aushängeschilder (`sign.icon`), Extras: `bell_tower`, `water_wheel` (drehend, auf der
Rückseite im Fluss), `forge_annex` (offener Unterstand mit glühender Esse → LightAnchor kind 'forge'),
`dovecote`, `balcony`, `tower`, `steps`, `porch`, `open_front`, `stilts`. Stile: timber, stone,
timber_stone, barn, temple (hohe Fenster, Strebepfeiler, Glockenturm), tower (rund/eckig, Kegeldach),
mill, stable, granary, hut. Fenster leuchten nachts warm (emissive, in `update` über nightFactor
und `lightVariant` zeitversetzt: Variante 0 aus ab 22:00, 1 ab 23:30, 2 ab 01:00, alle aus bis 17:30
und morgens ab 06:00 wieder aus). Kollision: ein `ColliderBox` pro Gebäude (+ Anbauten) mit tag 'building'.
Tür-Position: lokale (door.offset, size[1]/2) an der Vorderseite (+Z).

Prop-Typen (PropDef.type) im Außenbereich: `fountain` (Marktbrunnen mit Becken, Säule, Wasserspeier,
animierte Wasseroberfläche + kleine Spritzer; Collider), `market_stall` (Stand mit Stoffdach in `color`,
Waren je `variant`), `notice_board`, `lamp_post` (Laternenpfahl, LightAnchor nightOnly),
`bench`, `barrel`, `barrel_stack`, `crate`, `cart`, `cart_broken`, `wood_pile`, `anvil_outdoor`,
`scrap_pile`, `hay_bale`, `trough`, `well` (Ziehbrunnen mit Dach), `beehive`, `chicken_coop`,
`scarecrow`, `laundry_line`, `boat`, `fish_rack`, `gravestone`, `stone_wall` (points), `fence` (points,
Holzlattenzaun, blocksView:false), `hedge` (points), `flower_bed`, `signpost`, `wayside_shrine`,
`apple_tree`, `standing_stone`, `altar_stone`, `mill_sacks`, `rock_big`, `campfire_old`,
`castle_backdrop` (große, ferne Burgsilhouette „Burg Hohenstein“ auf einem Berg, außerhalb des Spielbereichs,
keine Kollision), `mountains_backdrop` (kein Mesh nötig, falls das Terrain das abdeckt – darf leer sein),
`brambles` (dichte Dornenranken, handle 'ruin.brambles', Collider id 'ruin.brambles'),
Ruine: `ruin_wall` (points, Höhe ≈ scale, gezackte Oberkante, Moos), `ruin_tower` (eingestürzter
Rundturm), `ruin_arch`, `ruin_pillar`, `rubble`, `ruin_floor` (zerbrochene Steinplatten, scale = Kantenlänge),
`ruin_seal` (Bodensiegel: zwei Varianten als handles 'ruin.seal.closed' – runenverzierte Steinplatte – und
'ruin.seal.open' – Öffnung mit Treppe nach unten; standardmäßig closed sichtbar), `brazier_old`, `ivy`,
`magic_wisps` (handle 'ruin.wisps': schwebende, pulsierende blaue Irrlichter, eigene Animation in update;
LightAnchor kind 'magic' mit `handle: 'ruin.wisps'`).
Sonderobjekte (SpecialDef): `rune_stone` (drei Runensteine; `variant` moon/river/oak mit sichtbarem Symbol;
Kindobjekt namens 'glow' mit emissivem Material, das das Spiel ein-/ausschaltet), `fountain`/`well`/`shrine`
(Modell kommt vom Prop – kein zweites Modell nötig), `brambles` (Modell vom Prop), `pedestal` im Tempel:
Podest + Amulett-Objekt als handle 'temple.amulet' (standardmäßig unsichtbar).
Truhen-Modelle (`ChestDef.model`): chest (Deckel als Kind 'lid' mit Scharnier hinten), crate, barrel,
sarcophagus (Deckel 'lid' verschiebbar). Aufsammelobjekte: kleines Modell nach `ItemDef.worldModel`
(Mondkraut leuchtet nachts schwach bläulich), leicht schwebend/rotierend ist NICHT gewünscht – ruhig am Boden
mit dezentem Glanz. Lesbares: `board`/`sign` (Schild am Pfosten), `tablet` (Steintafel), `book` (Buch auf
Unterlage), `letter`. `modelless: true` → kein Modell (Prop existiert bereits).

`buildInterior(region, areaId, mats)`: Raum nach `InteriorDef` (Boden, Wände mit Fachwerk/Stein, Decke mit
Balken, Fenster mit Tageslicht-Leuchten, Trennwände mit Durchgang, Eingangstür in der Südwand bei x=0 →
`doors.exit`), Möbel nach `furniture` (Typen siehe unten), Truhen/Pickups/Lesbares/Sonderobjekte/Betten
des Bereichs, Lichtanker aus `lights` (kind 'fire'/'candle'/'magic'), Kollision für Wände & größere Möbel
(Stühle/Hocker klein oder ohne Collider, damit Wege frei bleiben), `groundAt` (flach, y = 0).
Möbeltypen: table, table_round, table_small, chair, stool, bench, pew, bed, bed_double, shelf, bookshelf,
goods_shelf, jar_shelf, bottle_shelf, keg_rack, barrel, crate, sack, counter, bar_counter, platform_step,
fireplace, cooking_pot, anvil, forge, bellows, quench_tub, weapon_rack, armor_stand, workbench, grindstone,
ladder, tool_wall, cauldron, herb_rack, mortar_table, basket, plant_pot, altar, statue_goddess, candelabra,
candle, candle_stand, pillar, pillar_square, pedestal, banner, stained_window, rug, wardrobe, cupboard,
chest_decor, spinning_wheel, desk, papers, lectern, map_wall, stairs, stairs_up, door_back, lantern_hanging,
antlers, mug_set, plates, scales, hanging_goods, bread_basket, stone_coffin, bones, cobweb, urn, rubble,
brazier, rune_glow. Konventionen: Sitzfläche schaut nach lokal +Z, Betten Kopfende −Z, Wandmöbel mit
Rückseite an −Z. Sitzhöhe 0.45, Matratzenoberkante 0.55, Tischhöhe 0.78.
Dev-Harness: `dev/buildings.html` (+ .ts) zeigt Dorf und einzelne Innenräume mit Orbit-Kamera.

## 3. Natur & Atmosphäre (`src/engine/nature/`)

Exporte aus `src/engine/nature/index.ts`:

```ts
export type Quality = 'low' | 'medium' | 'high';
export function buildNature(region: RegionDef, hf: Heightfield, avoid: Collider[], quality: Quality): NatureArea;
export interface NatureArea extends BuiltArea { setQuality(q: Quality): void; }
export class SkySystem {
  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer);
  readonly sun: THREE.DirectionalLight;      // wirft Schatten; folgt dem Spieler (update)
  readonly hemi: THREE.HemisphereLight;
  nightFactor: number;                        // 0..1
  setQuality(q: Quality): void;               // Schattenauflösung / Schatten aus bei low
  setInterior(on: boolean, ambientColor?: number): void; // Himmel/Sonne/Nebel aus, Innenraum-Ambiente an
  update(minuteOfDay: number, dt: number, focus: THREE.Vector3, camera: THREE.Camera): void;
}
export class SmokeSystem { constructor(anchors: SmokeAnchor[]); readonly object: THREE.Object3D; update(dt: number, wind: number): void; }
```

- Terrain-Mesh aus `hf.triangulation()` (exakte Übereinstimmung mit `heightAt`), Vertex-Farben je
  `hf.groundAt` (Gras-Variationen, Wiese, Waldboden, Ufersand, Fels an Hängen, Ackerboden), plus Detailtextur.
  Wege/Straßen als überlagerte Bänder entlang `terrain.roads` (Textur Erde/Kies mit weichen Rändern,
  polygonOffset), Marktplatz-Pflaster (`plazas`), Felder als Decals (`fields`: Furchen; wheat → instanzierte
  Ähren, cabbage/vegetables → Kohlköpfe/Beete, herbs → Kräuterbeet, pasture → nur Wiese, soil → Furchen).
- Fluss: Band entlang `river.points` auf `waterLevel`, animierter Wasser-Shader (Strömung, Wellen,
  Uferschaum, Fresnel, Himmelsfarbe aus SkySystem, Nebel-kompatibel), leicht transparent.
- Vegetation per InstancedMesh mit Windbewegung im Vertex-Shader (onBeforeCompile): Bäume (Eiche, Tanne,
  Birke – je mehrere Varianten, stilisierte Kronen aus Blob-Clustern, glaubwürdige Stämme) in `forests`
  (Dichte, nicht auf Wegen/Wasser/Lichtungen/Gebäuden – `avoid` + `hf.roadDistance`), Einzelbäume auf Wiesen
  (`meadowTrees`), Büsche, Farne im Wald, Felsen, Pilze, Blumen; Gras-Büschel um den Spieler (Chunk-System,
  Dichte nach Qualität). Collider (Kreise) für Baumstämme und große Felsen zurückgeben (tag 'tree'/'rock').
- SkySystem: Himmelskuppel mit Farbverlauf nach Tageszeit, Sonne, Mond, Sterne nachts, stilisierte Wolken,
  Nebel passend zur Horizontfarbe, Sonnen-/Mondlicht-Farbe und -Intensität (Morgenrot, Mittag, Abendrot,
  blaue Nacht – nachts dunkel, aber spielbar), `nightFactor` (Sonnenaufgang 6:00, -untergang 20:00 mit
  weicher Dämmerung). Schatten-Kamera folgt `focus` (≈ 70 m Ausschnitt).
- Kaminrauch: weiche, sich ausdehnende Sprite-Partikel, Wind-Drift.
- Dev-Harness: `dev/nature.html` (+ .ts): Terrain + Natur + Himmel mit Zeitregler.

## 4. Audio & Symbole

`src/engine/audio.ts`:
```ts
export type SfxId = 'ui_click'|'ui_open'|'ui_close'|'ui_error'|'coin'|'pickup'|'equip'|'drink'|'eat'|
  'door_open'|'door_close'|'door_locked'|'chest_open'|'chest_close'|'page'|'quest_start'|'quest_update'|
  'quest_complete'|'heal'|'sleep'|'rune'|'rune_fail'|'seal_open'|'curse'|'cut'|'splash'|'jump'|'land'|
  'discover'|'bell'|'faint'|'save';
export type Surface = 'grass'|'stone'|'wood'|'dirt'|'water'|'sand';
export interface AmbienceState {
  interior: InteriorDef['ambient'] | null;   // null = draußen
  nightFactor: number; river: number; forest: number; village: number; // 0..1 Nähe/Intensität
  fire: number; forge: number;               // 0..1 Nähe zu Feuer/Esse
}
export type MusicMood = 'menu'|'village'|'night'|'tavern'|'temple'|'forest'|'ruin'|'crypt'|'none';
export class AudioEngine {
  init(): void;                                // bei erster Nutzergeste; idempotent
  setVolumes(v: { master: number; music: number; ambient: number; effects: number }): void; // 0..1
  play(id: SfxId, opts?: { volume?: number; pitch?: number }): void;
  footstep(surface: Surface, running: boolean): void;
  voice(pitch: number, syllables: number): void; // dezentes „Murmeln“ beim Dialog
  setAmbience(s: AmbienceState): void;
  setMusic(mood: MusicMood): void;              // weiche Überblendung, generative Musik (Laute/Harfe/Flöte)
  update(dt: number): void;
  suspend(): void; resume(): void;
}
```
Alles synthetisch (Rauschen, Oszillatoren, Filter, Hüllkurven) – angenehm, nicht schrill, dezent.

`src/ui/icons.ts`: `export function iconSvg(spec: IconSpec, size = 48): string` – stilisierte, gut lesbare
SVG-Symbole für **alle** `IconShape`-Werte (Umrisslinie, zwei Töne aus color/accent, leichte Schattierung).

## 5. Inhalte (Dialoge & Quests)

Dateien: `src/data/quests.ts` (`export const QUESTS: QuestDef[]`, `QUEST_MAP`), `src/data/dialogs/*.ts`,
`src/data/dialogs/index.ts` (`export const DIALOGS: DialogDef[]`, `DIALOG_MAP`). Ein Dialog pro NPC,
ID `dlg.<npcId>`. NPC-IDs und Rollen siehe `src/data/npcs.ts`. Bedingungen/Effekte exakt nach den Typen in
`src/data/types.ts` (`Condition`, `Effect`, `Requirement`). Platzhalter in Texten: `{player}` (Name),
`{race}` (Rassenname des Spielers), `{npc}`, `{gold}`.

Semantik (vom Spiel umgesetzt):
- Einstieg: erster `entries`-Eintrag mit erfüllten Bedingungen. Das Spiel setzt nach dem ersten Gespräch
  das Flag `met.<npcId>`; Begrüßungen sollen darauf reagieren.
- `options[].conditions` → verborgen, wenn nicht erfüllt. `options[].requires` → sichtbar aber gesperrt mit
  `reason` (z. B. „Nicht genug Gold“). `once: true` → nach Wahl ausgeblendet (wird gespeichert).
- Besuchte Knoten werden als `<dialogId>.<nodeId>` gespeichert (`visited`/`notVisited`).
- `goto` fehlt oder `'end'` → Gespräch endet. Effekte einer Option laufen vor dem Sprung.
- `openTrade` beendet den Dialog und öffnet das Handelsfenster. `service`: `rest` (zieht `cost` Gold ab,
  Spieler schläft bis 7:00 im Gästezimmer, volle Lebenspunkte), `heal` (zieht `cost` ab, volle LP),
  `cure` (zieht `cost` ab, hebt Fluch auf). Bei `cost` > 0 immer `requires: [{cond:{gold:cost}, reason:'Nicht genug Gold'}]`
  an die Option hängen.
- `giveItem` legt Gegenstände in den Rucksack (Belohnungen gehen nie verloren – notfalls Überladung),
  `takeItem` nimmt nur, wenn vorhanden (Option daher mit `requires hasItem` absichern).
- `completeQuest` vergibt die Belohnung des Endes genau einmal und setzt den Status.
- Questziele `type:'item'` zählen den aktuellen Inventarbestand (bereits gefundene Gegenstände zählen sofort);
  `type:'location'` erfüllt sich über das Entdeckungs-Flag `loc.<id>` (bereits besuchte Orte zählen);
  Stufen mit `next` wechseln automatisch, sobald alle Ziele erfüllt sind (auch kaskadierend direkt nach
  `startQuest`).
- Gegenstände, die in einem Ziel einer aktiven Quest vorkommen, können nicht verkauft/abgelegt werden.
- Weltflags, die das Spiel selbst setzt: `loc.<locationId>` (Ort entdeckt), `met.<npcId>`,
  `ruin.tablet_read` (Tafel gelesen), `ruin.seal_open` (Runenrätsel gelöst), `ruin.amulet_taken`
  (Amulett aus dem Sarg genommen → Fluch), `ruin.brambles_cut`, `rumor.ruin_lights`, `rumor.moonwort`
  (Aushang gelesen), `tavern.room_rented` (wird nach dem Schlafen gelöscht), `vex.departed`
  (Vex reist ab: Spiel setzt es beim ersten Tageswechsel nach dem Setzen von `vex.leaving`).
  Inhalts-Flags (von Dialogen gesetzt, vom Spiel ausgewertet): `amulet.temple` (Amulett liegt sichtbar im
  Tempel, Ruinenlichter erlöschen), `amulet.vex` (Vex nimmt es; zusätzlich `vex.leaving` setzen),
  `amulet.kept`, `blessing.elinor` (+10 max. LP dauerhaft), `berthold.angry`, `tavern.regular`,
  `thorgrim.friend`, `mirella.cleanse_unlocked` (Reinigungstrank im Sortiment).

### Quest 1 – `q_mead` „Met für den Goldenen Krug“ (Auftrag zwischen mehreren Bewohnern)
Auftraggeber Berthold (Wirt). Die Lieferung Honigmet von Hof Grünwiese ist überfällig.
Stufen: `ask_ida` (Ziel flag `q_mead.ida_talked`, next `get_fitting`) → `get_fitting` (Ziel item
`wheel_fitting` ×1, next `bring_fitting`) → `bring_fitting` (Ziel flag `q_mead.fitting_delivered`, next
`deliver_barrel`) → `deliver_barrel` (Ziel flag `q_mead.delivered`).
Ida: Karren mit gebrochenem Radbeschlag. Thorgrim fertigt `wheel_fitting`: (a) 20 Gold, (b) 2 `iron_ingot`
+ 5 Gold (Eisen gibt es bei Oswin, in der angespülten Kiste am Fluss und hinter der Schmiede),
(c) Zwerge (race dwarf) bekommen ihn umsonst (+ `thorgrim.friend`). Ida tauscht Beschlag gegen
`mead_barrel` (+ setzt `q_mead.fitting_delivered`). Abgabe bei Berthold → Ende `delivered`
(Belohnung 35 Gold + Flag `tavern.regular`, Berthold herzlich). Alternative: Oswin bietet 70 Gold für
das Fass → Ende `sold` (Status failed, Belohnung 70 Gold, Flags `berthold.angry`; Berthold kühl,
Zimmer teurer; Ida enttäuscht). Spricht man Ida vor Questbeginn an, kann sie die Quest selbst starten
(Hinweis auf Berthold) – Ziel `ask_ida` ist dann sofort erfüllt.

### Quest 2 – `q_moonwort` „Mondkraut für Mirella“ (Sammelauftrag)
Mirella braucht 5 `herb_moonwort` (9 Fundorte auf/um die Mondlichtung). Stufen: `collect` (item ×5, next
`return`) → `return` (flag `q_moonwort.delivered`). Hat der Spieler beim Annehmen schon genug, erkennt
Mirella das an. Abgabe mit Wahl: Ende `gold` (30 Gold + 2× `potion_heal`) oder Ende `cloak`
(`cloak_elven`). Beide setzen `mirella.cleanse_unlocked`. Mehr Kraut kann man ihr im Laden verkaufen.

### Quest 3 – `q_ruin` „Das Flüstern der Alten Warte“ (Erkundung)
Start bei Aldric (Dorfvorsteher) – auch über Vex oder nach Lesen des Aushangs möglich.
Stufen: `investigate` (location `loc.ruin`, next `read_tablet`) → `read_tablet` (flag `ruin.tablet_read`,
next `open_seal`) → `open_seal` (flag `ruin.seal_open`, next `find_source`) → `find_source` (item
`amulet_star` ×1, next `decide`) → `decide` (flag `q_ruin.decided`, next `report`) → `report`
(flag `q_ruin.reported`).
Rätsel (Spiel): Runensteine Mond → Fluss → Eiche. In der Gruft liegt das Sternenamulett im Steinsarg;
Nehmen löst einen Fluch aus (Spiel). Entscheidung (nur in Stufe `decide`, jeweils `setFlag q_ruin.decided`):
- bei Elinor: Amulett in den Tempel (`takeItem amulet_star`, `amulet.temple`, `blessing.elinor`,
  `setCurse false`, 40 Gold);
- bei Vex: Amulett verkaufen (`takeItem amulet_star`, 90 Gold, `amulet.vex`, `vex.leaving`);
- bei Elinor ODER Vex: behalten (`takeItem amulet_star`, `giveItem amulet_star_bound`, `amulet.kept`,
  `setCurse false`).
Bericht bei Aldric → Ende `temple` | `vex` | `kept` (je 50 Gold; Text passend zur Entscheidung, Bedingung
über die Flags). Hat der Spieler das Amulett schon vor Questbeginn, starten Aldric/Elinor/Vex die Quest und
sie springt automatisch zu `decide`.

### Quest 4 – `q_letter` „Ein Brief für die Brückenwache“ (kurz)
Aldric gibt `letter_elder`; Stufe `deliver` (flag `q_letter.delivered`); Rhogar nimmt den Brief → Ende
`default` (10 Gold). Rhogar erzählt danach vom Westpass.

### Dienstleistungen
Berthold: Zimmer (`service rest`, 10 Gold; 8 als Stammgast `tavern.regular`; 15 wenn `berthold.angry`)
und Handel `merchant.tavern` (Essen), Gerüchte (wechselnd, verweisen auf Quests/Orte). Elinor: Heilung
(`heal`, 15 Gold – kostenlos bei `amulet.temple`), Fluch aufheben (`cure`, 25 Gold – kostenlos bei
`amulet.temple`; nur anbieten wenn `{cursed:true}`), Informationen zu Tempel & Ruine. Oswin
`merchant.general`, Thorgrim `merchant.smith`, Mirella `merchant.herbalist` (+ Hinweise zu Tränken), Ida
`merchant.farm`.

## 6. Spiellogik (rein, ohne three.js) – `src/systems/`

Zustandstypen: `src/systems/state.ts` (`GameState`, `InventoryState`, `QuestState`, `MerchantState`,
`WorldState`, `DroppedItem`, `ActionResult`, `DerivedStats`). Alle Funktionen arbeiten auf `GameState`,
**mutieren nur bei Erfolg** (vorher vollständig prüfen, dann gemeinsam anwenden) und liefern deutsche
Fehlermeldungen. Keine DOM-/three-Abhängigkeiten (Vitest läuft in Node).

### 6.1 `stats.ts`
`computeStats(state): DerivedStats` – Basis aus `CONFIG.player`, Rassenbonus (`RaceDef.bonus`), Summe der
`ItemDef.stats` aller ausgerüsteten Gegenstände, Drachengeborene +2 Rüstung, Flag `blessing.elinor` +10 maxHp,
`capacity = CONFIG.inventory.baseSlots + race.bonus.slots`, `speedMul = race.speed × (1 + Σ item.speed)`,
`staminaRegen = CONFIG.player.staminaRegen + Σ`. `light` = max light der Ausrüstung.

### 6.2 `inventory.ts`  (Kapazitätsregel: jeder Stapel nicht-Quest-Gegenstände belegt 1 Platz;
stapelbare Gegenstände bis `maxStackOf(def)` pro Platz; Ausgerüstetes und Questgegenstände belegen keine Plätze)
```ts
usedSlots(inv: InventoryState): number
countItem(inv: InventoryState, id: string): number          // nur Rucksack (nicht Ausgerüstetes)
spaceFor(inv, id, capacity): number                         // wie viele Stück passen noch (Quest: Infinity)
addItem(inv, id, qty, capacity, opts?: { force?: boolean }): { added: number; overloaded: boolean }
      // füllt erst bestehende Stapel, dann neue Plätze; ohne force nur so viel wie passt;
      // force → alles (Belohnungen), Rucksack darf dann überladen sein
removeItem(inv, id, qty): boolean                           // alles-oder-nichts
isOverloaded(state): boolean                                // usedSlots > capacity
equipItem(state, id): ActionResult                          // 1 Stück aus Rucksack → Slot; vorheriges zurück (Platzprüfung netto)
unequipSlot(state, slot): ActionResult                      // braucht 1 freien Platz
useItem(state, id): ActionResult                            // Verbrauchsgut: hp/stamina (gedeckelt auf Max), cure → cursed=false
dropItem(state, id, qty, at: {area,x,y,z}, uid: string): ActionResult  // → world.dropped (bleibt aufhebbar)
pickUpDropped(state, uid): ActionResult                     // Platzprüfung; teilweise Aufnahme → Rest bleibt liegen
takePickup(state, pickupId): ActionResult                   // PickupDef aus Region (REGIONS) – nur einmal; Platzprüfung
takeFromChest(state, chestId, itemId, qty): ActionResult    // Truheninhalt aus world.chests ?? ChestDef.contents
takeAllFromChest(state, chestId): ActionResult              // nimmt so viel wie passt, Rest bleibt
chestContents(state, chestId): ItemStack[]
canDropOrSell(state, id): ActionResult                      // false für Questgegenstände, noSell, Quest-gesperrt
sortedStacks(inv): ItemStack[]                              // nach Kategorie, dann Name
normalizeInventory(inv): string[]                           // repariert (unbekannte IDs, 0-Mengen, Überstapel) → Warnungen
```

### 6.3 `trade.ts`
```ts
effectiveMarkup(state, merchantId): number                  // sellMarkup × Π flagModifiers (gesetzte Flags), min CONFIG.trade.minSellFactor
priceToBuy(state, merchantId, itemId): number               // Spieler kauft: max(def.value, ceil(value × markup)), mind. 1
priceToSell(state, merchantId, itemId): number              // Spieler verkauft: min(floor(value × buyRate), floor(value × 0.5)), ≥ 0
                                                            // Invariante: priceToSell ≤ priceToBuy für ALLE Händler-Kombinationen
ensureMerchant(state, merchantId): MerchantState            // legt Zustand aus MerchantDef an (Bestand, Gold, Tag)
merchantOffers(state, merchantId): { item: string; qty: number; price: number }[]  // requiresFlag beachten, qty>0
sellableItems(state, merchantId): { item: string; qty: number; price: number; allowed: boolean; reason?: string }[]
buy(state, merchantId, itemId, qty): ActionResult           // prüft qty>0 ganzzahlig, Bestand, Gold, Platz; dann Gold↔, Bestand−, Inventar+
sell(state, merchantId, itemId, qty): ActionResult          // prüft Besitz, Ankauf erlaubt, Quest-Sperre, Händlergold; dann alles gemeinsam
restockMerchants(state): void                               // täglich: restock-Einträge auf Grundmenge auffüllen (nie reduzieren),
                                                            // Gold += dailyGoldRecovery × Grundgold bis Grundgold
```

### 6.4 `conditions.ts`, `quests.ts`, `dialog.ts`
```ts
// conditions.ts
evalCondition(state, c: Condition): boolean ; evalAll(state, cs?: Condition[]): boolean
getFlag(state, f) / setFlag(state, f, v = true) / clearFlag(state, f)

// quests.ts
export interface QuestEvent { type: 'started'|'updated'|'completed'|'failed'; quest: string; title: string; text: string }
startQuest(state, questId): QuestEvent[]     // ignoriert, wenn schon gestartet; Journal + Kaskade (updateQuests)
setQuestStage(state, questId, stage): QuestEvent[]
completeQuest(state, questId, ending = 'default'): QuestEvent[]  // Belohnung genau einmal (rewardGranted), Status aus Ending
updateQuests(state): QuestEvent[]            // Auto-Fortschritt aller aktiven Quests (Stufen mit next), kaskadierend
objectiveProgress(state, questId): { id: string; text: string; done: boolean; current?: number; target?: number }[]
isItemQuestLocked(state, itemId): boolean    // Item-Ziel in aktueller oder späterer Stufe einer aktiven Quest
questStatus(state, questId): QuestStatus

// dialog.ts
export interface DialogServices {
  openTrade(merchantId: string): void;
  service(kind: ServiceKind, cost: number): void;   // Gold wurde bereits abgezogen
  notify(text: string): void;
  sound(id: string): void;
  questEvents(events: QuestEvent[]): void;
  itemsGained(item: string, qty: number): void;
}
export interface DialogView { dialogId: string; npcId: string; nodeId: string; text: string;
  options: { index: number; text: string; enabled: boolean; reason?: string }[]; ended: boolean }
startDialog(state, dialogId, svc): DialogView          // Einstieg + Knoten-Effekte, visited, setzt met.<npcId>
chooseOption(state, view, index, svc): DialogView      // prüft erneut Bedingungen/Anforderungen; once-Optionen; Effekte; goto
applyEffects(state, effects, svc): void                // alle Effect-Typen; takeGold/takeItem nur wenn möglich;
                                                      // 'service' zieht cost ab und ruft svc.service; danach updateQuests
formatText(state, text, npcId): string                // {player} {race} {npc} {gold}
```

### 6.5 `save.ts`, `newgame.ts`, `time.ts`
```ts
// newgame.ts
createNewGame(opts: { name: string; appearance: Appearance; outfitId: string; id?: string; now?: string }): GameState
   // CONFIG.startGold, CONFIG.startHp, Startkleidung ausgerüstet (OUTFITS), START_ITEMS + extraItems,
   // Spawn START_REGION.startSpawn (y = 0, das Spiel setzt die Höhe), Tag/Uhrzeit aus CONFIG.time,
   // alle Händler initialisiert, stamina = max

// time.ts
advanceTime(state, minutes): { daysPassed: number }    // rollt Tage über; ruft restockMerchants bei Tageswechsel
sleepUntil(state, minuteOfDay): { daysPassed: number } // nächster Zeitpunkt dieser Uhrzeit (mind. +1 h)
nightFactorAt(minute): number                          // 0..1, Dämmerung weich (identisch zur Darstellung)

// save.ts
export const SAVE_FORMAT = 'eichenfurt-save';
serializeSave(state): string        // { format, version: CONFIG.saveVersion, savedAt, checksum, meta:{name, race, area, day, minute, playTime, location}, data: state }
deserializeSave(text): { ok: true; state: GameState; warnings: string[] } | { ok: false; error: string }
   // Fehlerarten (verständliche deutsche Meldungen): kein JSON / falsches Format / neuere Version
   // („Dieser Spielstand stammt aus einer neueren Spielversion …“) / Prüfsumme falsch („beschädigt“) /
   // Pflichtfelder fehlen. Ältere Versionen → MIGRATIONS[v] schrittweise. Danach sanitize:
   // unbekannte Gegenstände/Händler/Quests entfernen (Warnung), Aussehen per sanitizeAppearance,
   // Werte klemmen, Duplikate in pickupsTaken entfernen, Ausrüstung im falschen Slot zurück in den Rucksack.
export const MIGRATIONS: Record<number, (data: any) => any>  // v → v+1
export interface KeyValueStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; }
export class SaveStore {
  constructor(storage: KeyValueStorage, prefix = 'eichenfurt.');
  slots(): { id: SlotId; label: string; meta: SaveMeta | null; error?: string }[]   // 'auto','quick','slot1'..'slot5'
  save(slot: SlotId, state): ActionResult
  load(slot: SlotId): ReturnType<typeof deserializeSave>
  remove(slot: SlotId): void
  latest(): SlotId | null                                    // jüngster gültiger Stand (für „Fortsetzen“)
}
```

### 6.6 Räumliche Logik – `src/world/collision.ts`, `src/world/navigation.ts`, `src/systems/schedule.ts`
```ts
// collision.ts (Collider aus engine/types.ts – reine Datentypen)
export class CollisionWorld {
  constructor(colliders: Collider[], cellSize = 8);          // räumliches Hash-Gitter
  add(c: Collider): void; remove(id: string): void;          // dynamisch (z. B. Dornen entfernt)
  query(x, z, r): Collider[];
  /** Kreis (Spieler/NPC) aus allen Collidern herausschieben; gibt korrigierte Position zurück */
  resolveCircle(x, z, r, opts?: { ignoreId?: string; footY?: number }): { x: number; z: number; hit: boolean };
  /** Strahl gegen Collider mit Höhenbereich (blocksView !== false) → Abstand des ersten Treffers oder Infinity */
  raycast(origin: [number,number,number], dir: [number,number,number], maxDist: number, opts?: { ignoreIds?: string[] }): number;
  segmentClear(ax, az, bx, bz, radius): boolean;            // für Navigationsverbindungen
}
// navigation.ts
export class NavGraph {
  constructor(nodes: NavNodeDef[], links: [string,string][], collisionByArea: (area: string) => CollisionWorld | null, opts?: { maxLink?: number; radius?: number });
  // automatische Kanten innerhalb eines Bereichs, wenn Abstand ≤ maxLink (Standard 26 m) und segmentClear;
  // explizite links verbinden Bereiche (Türen, offstage) mit Kosten 1
  node(id): NavNodeDef | undefined;
  nearestNode(area, x, z): NavNodeDef | null;                // nächster Knoten mit freier Sicht
  findPath(fromId, toId): string[] | null;                   // A*
  isConnected(a, b): boolean;
}
// schedule.ts
activeEntry(npc: NpcDef, minuteOfDay: number): { entry: ScheduleEntry; index: number }   // letzter Eintrag mit at ≤ minute (zyklisch)
```

## 2a. Aufteilung der Builder (verbindlich, ersetzt die Export-Liste in Abschnitt 2)

Gemeinsam (bereits vorhanden, nicht ändern – nur erweitern, falls nötig, rückwärtskompatibel):
`builders/textures.ts` (Canvas-Texturen), `builders/materials.ts` (`createMaterialLibrary()`, gecachte
Materialien inkl. `vertexColor`/`vertexColorWood` für viele kleine Teile in einem Drawcall, `windowGlass(v)`,
`lanternGlass`, `glow()`; `update(nightFactor, minute)` steuert Fensterleuchten), `builders/sink.ts`
(`GeometrySink.add(geo, mat, matrix, {color, uv:'box'|'keep', uvScale})` → statische Geometrie wird pro
Material zusammengeführt; `BuildContext` mit `sink`, `root` (für bewegliche Objekte), `colliders`, `lights`,
`smoke`, `doors`, `handles`, `updaters`; `trs()`-Matrixhelfer; `applyBoxUV`). Statische Teile IMMER über
`ctx.sink` hinzufügen; nur bewegliche/umschaltbare Objekte (Türblätter, Truhendeckel, Pickups, Handles,
Wasserrad, Irrlichter) als eigene Meshes unter `ctx.root`.

**Teil B1 – Gebäude & Bauwerke** (eigene Dateien):
- `builders/buildings.ts`: `export function buildBuildings(region: RegionDef, ctx: BuildContext): void`
  – alle `region.buildings` (inkl. Fenster, Schornsteine → `ctx.smoke`, Aushängeschilder, Extras,
  animierbare Türen der Gebäude mit `door.interior` → `ctx.doors[building.id]`, Collider tag 'building'
  mit `id = building.id`). Wasserrad drehend über `ctx.updaters`.
- `builders/bridge.ts`: `export function buildDecks(region, ctx): void` – Steinbrücke (Bögen, Brüstung als
  Collider an beiden Längsseiten, Deck exakt `deckHeightAt`) und Holzsteg (Pfähle, Bohlen).
- `builders/ruin.ts`: `export function buildRuin(region, ctx): void` – Prop-Typen `ruin_wall`, `ruin_tower`,
  `ruin_arch`, `ruin_pillar`, `rubble`, `ruin_floor`, `ruin_seal`, `brazier_old`, `ivy`, `magic_wisps`,
  `brambles`; Sonderobjekte `kind: 'rune_stone'` (Modell + Kind 'glow', handle = SpecialDef.id, Collider).
- `builders/backdrop.ts`: `export function buildBackdrop(region, ctx): void` – `castle_backdrop`
  (+ optional ferne Bergsilhouetten bei `mountains_backdrop`).

**Teil B2 – Requisiten, Weltobjekte & Innenräume** (eigene Dateien):
- `builders/props.ts`: `export function buildOutdoorProps(region: RegionDef, ctx: BuildContext): void` – alle
  übrigen Prop-Typen des Außenbereichs (alles außer den B1-Typen oben).
- `builders/worldObjects.ts`: `export function buildWorldObjects(region: RegionDef, areaId: string, ctx: BuildContext): void`
  – Truhen (`handles[chest.id]`, Kind 'lid'; Collider mit `id = chest.id`), Aufsammelobjekte
  (`handles[pickup.id]`), Lesbares ohne `modelless` (`handles[readable.id]`, Collider), Sonderobjekt
  `pedestal` (`handles['temple.amulet']` unsichtbar). Für den Bereich `areaId` filtern.
- `builders/itemModel.ts`: `export function createItemModel(item: ItemDef): THREE.Object3D` (≈ 0.2–0.5 m,
  Ursprung am Boden) – auch für abgelegte Gegenstände verwendet.
- `builders/furniture.ts` + `builders/interior.ts`:
  `export function buildInteriorArea(region: RegionDef, areaId: string, mats: MaterialLibrary): BuiltArea`
  (ruft intern `buildWorldObjects(region, areaId, ctx)` auf; `doors.exit` = Eingangstür; `groundAt` = 0).

**Zusammenbau (Hauptentwickler)**: `builders/index.ts` ruft für den Außenbereich nacheinander
`buildBuildings`, `buildDecks`, `buildRuin`, `buildBackdrop`, `buildOutdoorProps`,
`buildWorldObjects(region, 'eichenfurt.exterior', ctx)` auf und finalisiert mit `finalizeBuildContext(ctx, 40)`.
