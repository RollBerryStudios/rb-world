# RollBerry World erweitern

Alle Spielinhalte sind **strukturierte Daten mit stabilen IDs** (`src/data/…`). Darstellung, Logik und Speicherung
greifen ausschließlich über diese IDs darauf zu. Daraus folgen drei Regeln:

1. **IDs nie umbenennen oder wiederverwenden.** Spielstände referenzieren Gegenstände, Truhen, Aufsammelobjekte,
   Bereiche, Quests, Gruppen, Proben und Flags per ID. Neue Inhalte bekommen neue IDs.
2. **Neue Inhalte ergänzen, alte nicht löschen.** Unbekannte IDs in alten Spielständen werden beim Laden mit einer
   Warnung entfernt (`sanitizeState` in `src/systems/save.ts`) – das ist ein Notbehelf, kein Arbeitsweg.
3. **Nach jeder Änderung `npm test` ausführen.** `tests/content*.test.ts` prüfen Dialog-, Quest-, Gegenstands-,
   Händler-, Gruppen- und Talentverweise und spielen alle Aufträge durch; `tests/navigation.test.ts` prüft die
   Erreichbarkeit aller Tagesablauf-Knoten, `tests/dungeon_*.test.ts` den Silberstollen.

Ändert sich das **Format** des Spielstands (nicht nur der Inhalt), erhöhe `CONFIG.saveVersion` in `src/config.ts`
und ergänze in `MIGRATIONS` (`src/systems/save.ts`) eine Funktion `alteVersion → alteVersion + 1`.

Die Regeln des Heldensystems beschreibt der Bauplan `docs/SPEC_WELT.md`; maßgeblich für Werte und Verhalten ist der
Code (`src/data/hero/`, `src/rules/`, `src/config.ts`). Betrieb, Aufbau und offene Punkte: `docs/UEBERGABE.md`.

---

## Heldensystem

### Ein Volk hinzufügen

1. `src/data/races.ts` → Eintrag in `RACES` (Aussehen: Körper, Haut, Haare, Ohren, Merkmale, Optionen,
   Gesichtsvorlagen, Namen) und die ID in `RaceId` (`src/data/types.ts`).
2. `src/data/hero/races.ts` → Heldenwerte des Volkes:

```ts
goliath: {
  race: 'goliath',
  statBonus: { kraft: 1 },
  talents: ['einschuechtern'],
  hpBonus: 4,
  passive: { id: 'stone_skin', name: 'Steinhaut', description: 'Berührungen von Kreaturen kosten dich weniger Leben.' },
},
```

- Sichtbare Merkmale über `features` und `ears` wirken sofort. Neue Rassenoptionen werden in
  `src/engine/character/head.ts` bzw. `body.ts` ausgewertet (`appearance.raceOptions[...]`).
- Eine neue Passiv-ID (`PassiveId`) braucht eine Auswertung dort, wo sie wirken soll (z. B. `src/rules/groups.ts`
  für Kreaturschaden, `src/rules/requirements.ts` für Fallen/Verstecke).
- Optional `ability`: eine Volksfähigkeit (wie der Drachenodem), siehe „Fähigkeiten“.

### Eine Klasse hinzufügen

`src/data/hero/classes.ts` (ID in `ClassId`):

```ts
{
  id: 'druid', name: 'Druide', description: '…', playstyle: 'Naturverbunden, besänftigt Tiere',
  stats: { kraft: 1, geschick: 2, magie: 3 },     // Summe 6
  hpBonus: 4,
  talents: ['natur', 'tiere', 'heilkunde'],
  abilities: ['soothe_beasts', 'healing_light', 'camouflage'],
  kit: { equipment: { mainHand: 'staff_oak', body: 'leather_armor' }, items: [{ id: 'herb_sage', qty: 3 }] },
  color: '#5a8a3a', icon: 'herb',
}
```

Die Fähigkeiten erhalten ihre Freischaltstufe in `src/data/hero/abilities.ts` (`unlock: { class: 'druid', level: 3 }`).
Generator, Heldenbogen, Stufenaufstieg, Fähigkeitenleiste und Dialogbedingungen (`{ class: 'druid' }`) übernehmen
die Klasse automatisch. Ein Klassenwappen für die Oberfläche: `classEmblemHtml` in `src/ui/abilityIcons.ts`.

### Hintergründe und Talente

- Hintergrund: `src/data/hero/backgrounds.ts` (Talente, Merkmal, Startgegenstände, Gold, Farbe, Symbol). Beim
  Spielstart wird das Flag `bg.<id>` gesetzt – Händler (`flagModifiers`) und Dialoge können darauf reagieren.
- Talent: ID in `TalentId` (`types.ts`) und Eintrag in `src/data/hero/talents.ts` (Name, ein Satz Nutzen, Symbol,
  Farbe). Talente sind Ja/Nein – eine Figur hat sie aus Klasse, Volk, Hintergrund oder als Bonustalent (Menschen).

### Fähigkeiten

`src/data/hero/abilities.ts`:

```ts
{ id: 'wild_calm', name: 'Ruf der Wildnis', description: 'Tiere in 12 m werden 20 s lang zahm.',
  effect: 'soothe_beasts', unlock: { class: 'druid', level: 5 }, cooldown: 45, duration: 20, radius: 12,
  affects: ['beast'], resolves: 'calm', fx: 'calm', icon: 'herb', color: '#6a9a3a' },
```

- Die ID gehört in `AbilityId` (`src/data/types.ts`).
- `effect` wählt eine vorhandene Wirkung der Laufzeit (`AbilityEffectId` – die IDs der vorhandenen Fähigkeiten,
  ausgewertet in `src/engine/abilities/logic.ts` → `planUse`, Wirkung auf Kreaturen über `creatureEffectFor`).
  Eine **neue** Wirkung braucht dort eine Zeile Logik und in `src/engine/abilities/visuals.ts` einen Effekt.
- `resolves`: Diese Wirkung kann eine Gruppe an ihrem Heimatort lösen (siehe „Kreaturen & Gruppen“).
- Magie verlängert Dauer und Radius (10 % je Punkt über 2); Stufe 2 und 4 verbessern vorhandene Fähigkeiten.
- Gegenstände mit Wirkung: `use: { ability: 'spark_powder' }` in `items.ts` – sie erscheinen auf den Tasten 5–8.

### Erfahrung & Stufen

`CONFIG.hero.xpTable` (Stufe 1–5), EP-Standardwerte (`CONFIG.hero.xp`), Leben-Formel und Schutzfaktor stehen in
`src/config.ts`. EP vergeben: `QuestReward.xp`, Effekt `{ type: 'giveXp', amount, reason }`, `xp` an Gruppen und
Welt-Aktionen.

---

## Gegenstände

Datei: `src/data/items.ts` → Eintrag in `ITEMS`.

```ts
{ id: 'cloak_fur', name: 'Pelzumhang', description: 'Wärmt in kalten Bergnächten.', category: 'equipment',
  value: 45, stackable: false, slot: 'cloak', stats: { armor: 1, maxStamina: 5 },
  icon: { shape: 'cloak', color: '#8a6a4a', accent: '#e8dcc0' },
  visual: { kind: 'cloak', color: '#8a6a4a', color2: '#5a4430', color3: '#c8a040', length: 0.9 } },
```

- `stats.armor` ist **Schutz** (verringert den Schaden durch Kreaturen um 8 % je Punkt, höchstens 6).
- `category`: `equipment` | `consumable` (`use: { hp, stamina, cure, antitoxin, ability }`) | `material` | `quest`.
- `icon.shape`: siehe `IconShape` in `types.ts` (Symbole in `src/ui/icons.ts`).
- `visual.kind`: siehe Kommentar bei `VisualSpec`; neue Arten in `src/engine/character/props.ts` bzw. `body.ts`.
- `worldModel`: Modell, wenn der Gegenstand in der Welt liegt (`src/engine/builders/itemModel.ts`).
- Verkaufen: `stock` eines Händlers in `src/data/merchants.ts` (`restock: true` = täglich auffüllen).

## Einen Bewohner (NPC) hinzufügen

1. `src/data/npcs.ts` → `NPCS`: Aussehen, Ausrüstung, Biografie, Beziehungen, `dialog: 'dlg.<id>'`, optional
   `merchant`, `voice`, `presentWhen` und Tagesablauf:

   ```ts
   schedule: [
     { at: 0,       node: 'home.house_weber', activity: 'sleep' },
     { at: 7 * 60,  node: 'market.stall2',    activity: 'idle' },
     { at: 12 * 60, node: 'market.n', activity: 'wander', wander: ['market.n', 'market.e', 'market.s'] },
     { at: 20 * 60, node: 'tavern.seat10',    activity: 'drink' },
   ],
   ```

   `home.*`-Knoten liegen im unsichtbaren Bereich `offstage` und sind über einen `navLink` mit der Haustür verbunden.
2. Dialog anlegen (nächster Abschnitt) und in `src/data/dialogs/index.ts` importieren.
3. **Zurufe** im Vorbeigehen: `src/data/barks.ts` – kurze Sätze mit Bedingungen (Tageszeit, Wetter, Quest, Klasse …).
   Was einen Ort oder eine Tätigkeit voraussetzt, bekommt `at` (Ort), `hour`, `walking` oder `activity`; die Regeln
   für Tagespläne, Begrüßungen und Zurufe stehen in `docs/UEBERGABE.md` („verbindlich seit 2.24“) und laufen als Tests.
4. `npm test`.

## Dialoge schreiben

Datei `src/data/dialogs/<npcId>.ts` exportiert `dialog: DialogDef`. Texte, Bedingungen und Konsequenzen sind
reine Daten (ausgewertet in `src/systems/dialog.ts` und `conditions.ts`).

```ts
nodes: {
  hub: {
    text: [{ when: [{ hour: [20, 24] }], text: 'So spät noch unterwegs, {player}?' }, { text: 'Was führt dich zu mir?' }],
    mood: 'happy',
    options: [
      // Talent-Option: sichtbar für alle, gesperrt mit Grund, wenn das Talent fehlt – das Spiel zeigt „[Überreden]“
      { text: 'Ein kleiner Nachlass für eine alte Freundin?', requires: [talent('ueberreden')],
        effects: [{ type: 'setFlag', flag: 'hilde.discount' }, xp('Hilde überredet')], goto: 'deal' },
      // Wert-Option („[Kraft 4]“) und Alternative ohne Hürde
      { text: 'Ich trage dir die Kisten.', requires: [stat('kraft', 4)], goto: 'thanks' },
      { text: 'Ich zahle dir 10 Gold dafür.', requires: [gold(10)], effects: [{ type: 'takeGold', amount: 10 }], goto: 'deal' },
      { text: 'Zeig mir deine Waren.', effects: [{ type: 'openTrade', merchant: 'merchant.hilde' }] },
      { text: 'Bis bald.', goto: 'end' },
    ],
  },
}
```

- Hilfsfunktionen in `src/data/dialogs/hurdles.ts`: `talent`, `anyTalent`, `stat`, `klass`, `race`, `background`,
  `gold`, `xp`. Das Etikett der Option leitet das Spiel aus der ersten Talent-/Wert-/Klassen-/Volks-/
  Hintergrundbedingung ab. **Jede Hürde braucht einen Weg, den jede Figur gehen kann** (Gold, Gegenstand, Umweg).
- `conditions` blenden Optionen aus, `requires` zeigen sie gesperrt mit Begründung an; `once: true` = einmalig.
- Effekte: `setFlag`, `clearFlag`, `startQuest`, `setStage`, `completeQuest`, `giveItem`, `takeItem`, `giveGold`,
  `takeGold`, `giveXp`, `heal`, `damage`, `openTrade`, `service`, `notify`, `sound`, `setCurse`,
  `resolveGroup` (Gruppe friedlich lösen), `alertEncounter` (Gruppe jagt sofort).
- `mood` (optional) steuert Mimik und Namensschild-Farbe; ohne Angabe wird sie aus dem Text geschätzt.
- Platzhalter: `{player}`, `{race}`, `{npc}`, `{gold}`. Täglich wiederholbare Optionen: Flags mit Präfix `daily.`
  werden bei Tageswechsel gelöscht.

## Einen Auftrag (Quest) hinzufügen

Datei `src/data/quests.ts` → `QUESTS`.

```ts
{
  id: 'q_wolle', title: 'Wolle für Hilde', giver: 'hilde', summary: 'Hilde braucht Wolle für Wintermäntel.',
  stages: [
    { id: 'collect', journal: 'Hilde braucht fünf Wollknäuel …',
      objectives: [{ id: 'wool', text: 'Besorge 5 Wollknäuel', type: 'item', item: 'wool', count: 5 }], next: 'bring' },
    { id: 'bring', journal: 'Ich habe genug Wolle.',
      objectives: [{ id: 'give', text: 'Bring die Wolle zu Hilde', type: 'flag', flag: 'q_wolle.done' }] },
  ],
  endings: { default: { title: 'Warme Mäntel', journal: 'Hilde war begeistert.', status: 'completed',
                        reward: { gold: 20, xp: 120, items: [{ id: 'cloak_fur', qty: 1 }] } } },
}
```

- Zieltypen: `item`, `location` (Flag `loc.<id>`), `flag`, `encounter` (Gruppe gelöst). Stufen mit `next` wechseln
  automatisch. Belohnungen (Gold, EP, Gegenstände) werden genau einmal vergeben.
- Karten-/Kompassmarkierung je Stufe: `src/data/questMarkers.ts` (auch mit `variants` und Bedingungen).
- **Selbsttätiges Ende:** `autoEnding: 'arrived'` schließt die Quest mit diesem Ende ab, sobald die Ziele der letzten
  Stufe (ohne `next`) erfüllt sind – ohne Dialog-Effekt (Beispiel: Einstieg `q_arrival`, Ziel `met.berthold`).
  `START_QUEST` (in `quests.ts`) startet das Spiel selbst bei jedem neuen Spiel; der Einstieg zählt nicht zum
  Fortschritt „Aufträge x/y“ der Spielstände.
- Das erste Gespräch mit einem Bewohner setzt `met.<npc>`; Ziele „Sprich mit …“ werden gleich danach gewertet.

## Tastenbelegung

`src/systems/keymap.ts`: neue Aktion in `ACTIONS` (ID, Name, Standardtaste, Gruppe) – sie erscheint von selbst in den
Einstellungen. Auswerten in `Game.onKey` (Handlungen) bzw. `PANEL_OF_ACTION` in `ui/index.ts` (Fenster). Texte, die
eine Taste nennen, holen sie mit `keyOf('<aktion>')` – nie den Buchstaben fest in den Text schreiben.

## Tipps beim ersten Mal

Datei `src/systems/hints.ts` → `HINTS`. Ein Tipp hat eine `id` (gespeichert als Flag `hint.<id>`, also einmal je
Spielstand), eine `priority` (Gefahr vor Komfort), eine Bedingung `when(ctx)` und einen Text `text(ctx)`. Den Kontext
(`HintContext`: Interaktionshinweis sichtbar/gesperrt, bemerkt, Leben, Heiltrank, Stufenaufstieg, Fluch, Überladen,
Nacht, aktive Aufträge, Spielzeit) füllt `Game.updateHints` zweimal je Sekunde. Neue Bedingungen dort ergänzen. Tipps
erscheinen höchstens alle `HINT_GAP_SEC` Sekunden, nicht im Gespräch und nicht über Fenstern; Texte kurz halten
(ein, zwei Sätze), Tasten nennen, nie von Töten sprechen.

## Einblendungen und Meldungen

- `ui.notify(text, kind)` – Meldung links (im Spiel) bzw. oben (Menüs); `kind: 'hint'` für Tipps (bleibt 10 s).
- `ui.questEvent(e)` und `ui.banner(title, sub)` teilen sich eine Warteschlange (eine Mitte-Einblendung zur Zeit);
  Banner verfallen nach 7 s Wartezeit. Keine eigenen Einblendungen mittig daneben bauen – sonst überlagern sie sich.
- Der „Bemerkt!“-Hinweis setzt `has-alert` am HUD; die Auftragskarte rückt dann eine Zeile tiefer.
- Solange ein Gespräch oder Fenster offen ist, hält `Hud.setHold(true)` die Warteschlange an (gesetzt in
  `UIController.syncMode`); eine gerade laufende Auftragskarte kommt danach erneut, ein Ortsbanner entfällt.
- Anlaufstellen auf der Karte: `MAP_SERVICE_LABEL` in `game.ts` (Gebäude-ID → Kurzname).
- Kompass: Orte nur bis 90 m, höchstens drei (`systems/hudLogic.ts`, `compassLocations`).

---

## Kreaturen & Gruppen

Kreaturen sind Gefahren, keine Gegner – nichts wird getötet.

1. **Kreatur** `src/data/hero/creatures.ts`:

```ts
{ id: 'boar', name: 'Wildschwein', model: 'wolf', kind: 'beast', noticeRadius: 12, walkSpeed: 1.2, chaseSpeed: 5.5,
  touchDamage: 4, reactsTo: ['scare', 'calm', 'bait'], traits: [], description: '…' },
```

   `model` wählt ein Modell aus `src/engine/monsters/` (`createCreatureModel`); ein neues Modell braucht dort einen
   Baustein (Vierbeiner/Humanoide/Spinne sind als Vorlage vorhanden). Reaktionen: `scare`, `calm`, `bait`, `ward`,
   `light`, `fire`, `smoke`, `parley`.

2. **Gruppe** `src/data/world/<region>/encounters.ts` (`EncounterDef`):

```ts
{ id: 'enc.boars', name: 'Wildschweinrotte', area: 'eichenfurt.exterior', center: [60, 120],
  monsters: [{ id: 'b1', monster: 'boar', pos: [58, 118] }, { id: 'b2', monster: 'boar', pos: [62, 121] }],
  leashRadius: 35, homeRadius: 12, xp: 120, resolvedBy: ['scare', 'calm'],
  when: [{ hour: [6, 21] }], onResolve: [{ type: 'setFlag', flag: 'boars.gone' }] },
```

   - `when` (z. B. nur nachts), `ambushFlag` (erscheint erst bei gesetztem Flag), `respawnDays` (kehrt wieder),
     `parley` (Anführer verhandelt statt zu jagen – Dialog wie bei Krummzahn).
   - Wirkt eine passende Fähigkeit oder ein Gegenstand am Heimatort (`homeRadius`), ist die Gruppe gelöst:
     `world.encounters[id] = { done, outcome, day }`, EP und `onResolve` werden vergeben. Unterschiedliche Folgen je
     Lösungsart: `GROUP_OUTCOME_EFFECTS` in derselben Datei.
   - Quest-Ziel: `{ type: 'encounter', encounter: 'enc.boars' }`.

## Welt-Aktionen, Schlösser, Fallen, Verstecke

- **Welt-Aktion** (Sonderobjekt `kind: 'check'` mit `action`): mehrere Wege, einer genügt.

```ts
{ id: 'chk.old_well', kind: 'check', area: A, pos: [12, 40], label: 'Alter Brunnen', model: 'boulder',
  action: { id: 'chk.old_well', prompt: 'In den Brunnen hinabklettern',
    ways: [{ requires: [{ stat: 'geschick', min: 3 }], label: '[Geschick 3]' },
           { requires: [{ hasItem: 'rope' }], label: 'Mit dem Seil', text: 'Du knotest das Seil fest …' }],
    successText: 'Unten glitzert etwas.', blockedText: 'Zu steil ohne Seil oder Geschick.',
    effects: [{ type: 'giveItem', item: 'gem_amber' }], hideAfterSuccess: true, xp: 20 } },
```

- **Wege mit eigenen Folgen:** Ein Weg kann zusätzlich zu den gemeinsamen `effects` der Aktion eigene `effects`
  tragen. Stehen mehrere Wege offen, fragt das Spiel, welchen man geht – so entsteht eine Entscheidung am Objekt
  (Beispiel: Sternenherz `main.star_heart` in `mine.ts`, jeder Weg setzt sein Ende-Flag). Etiketten stehen in
  eckigen Klammern.
- **Wartezeit:** `channel: { seconds, text }` macht aus der Aktion eine Handlung über mehrere Sekunden (Ritus,
  Angeln); Bewegung oder Berührung durch Kreaturen bricht sie ab. `repeatable: true` erlaubt Wiederholung.
- **Angeln** (`src/data/fishing.ts`): neue Art in `FISH` (mit Gegenstand in `items.ts`) und als `bites`-Eintrag einer
  Stelle in `FISHING_SPOTS` (Art, Stunden, Tageszeit fürs Etikett). Je Stelle dürfen sich die Stunden nicht
  überschneiden (Test). Einmal am Tag je Art über `daily.fish.<art>`. Rezepte für Rosa: `RECIPES` in derselben
  Datei (Fischart, Anzahl, Gericht, Feuerholzgeld) – die Gesprächszeilen entstehen daraus.
- **Schloss** an Truhe, Portal oder Käfig: `lock: { key: 'mine_key', breakKraft: 4, tinker: true }` – Schlüssel,
  Talent „Schlösser knacken“ + Diebeswerkzeug, Gnome (Tüftler) oder Kraft.
- **Falle** (`region.traps`): `{ id, name, area, pos, radius, kind: 'darts' | 'pit' | 'rockfall' | 'blade' | 'bell',
  damage, onTrigger }`. Wer Fallenkunde/Spürsinn hat (bzw. Gnom, Zwerg im Stollen), erkennt sie und kann sie entschärfen.
- **Versteck**: `hidden: true` an Truhe oder Aufsammelobjekt – sichtbar für Spürsinn, Waldelfen, Zwerge im Stollen
  oder über die Fährtensicht des Waldläufers.
- Darstellung der Zustände (offen, entschärft, gefunden, weggeräumt) übernimmt `World.syncState`.

## Gebäude, Innenräume und Dungeons

Datei `src/data/world/eichenfurt/exterior.ts` → `BUILDINGS`.

```ts
{ id: 'house_hilde', name: 'Hildes Haus', style: 'timber', pos: [-60, -45], rot: Math.PI / 4, size: [8, 7],
  floors: 2, roof: 'gable', roofColor: 'red', wallColor: '#efe4cc',
  door: { offset: 0, interior: 'house_hilde' }, chimneys: [[2, 1]], lightVariant: 1, extras: ['flower_boxes'] },
```

- **Begehbar machen:** `InteriorDef` mit derselben ID in `interiors.ts` (Raumgröße, Boden, Wände, Möbel, Lichter,
  Fenster, Atmosphäre). Tür, Portal, Spawnpunkte und Navigationsverbindung entstehen automatisch.
- **Dungeon:** Ein `InteriorDef` mit `dungeon: { cell: 2, ceiling: 3.2, map: [...] }` – eine ASCII-Karte (Legende
  in `src/world/dungeon.ts`). Der Builder (`src/engine/builders/dungeon.ts`) erzeugt Boden, Felswände, Decke,
  Stempel, Lichter und Wegsuche; Beispiel: `src/data/world/eichenfurt/mine.ts` (Silberstollen).

### Nah- und Fernform der Gebäude (seit 3.1)

- Jedes größere Bauteil hat zwei Fassungen: eine einfache mit `detail: 'far'` (Quader, Dachplatte; wirft immer den Schatten)
  und eine ausgearbeitete mit `detail: 'detail', cast: false`. `'mid'` gilt nur dazwischen (flaches Fachwerk, einfache
  Fensterrahmen). Die Entfernungen stehen in `lodRanges` (`builders/staticlod.ts`).
- Bausteine in `builders/arch/near.ts`: `wallPanel` (Wand mit Öffnungen und Laibungen), `hewn`/`hewnBeam` (behauene Balken),
  `stoneBox`, `ashlarBlock` (Werkstein); Dächer in `roofs_near.ts`, Blumen und Efeu in `plants.ts`.
- `Patch.tri`/`quad` bestimmen die sichtbare Seite aus der Normalen. Weicht die Lichtnormale stark von der Fläche ab, die
  Außenrichtung `out` mitgeben – sonst fehlt die Fläche im Bild. `tests/look_b1.test.ts` sucht nach solchen Löchern.
- Türen, Hindernisse, Lichter und Rauch hängen nicht an der Nahform und bleiben beim Umbau unverändert.

### Hände, Haare und Umhänge in Bewegung (seit 3.3)

- **Handhaltung:** Tabelle `POSES` in `character/hands_pose.ts` (Beugung je Fingerglied, Neigung, Daumen). Jede Haltung gilt für
  beide Hände, alle Völker, Goblins und Skelette. Gesten setzen sie mit `fingers(...)` in `gestures.ts`.
- **Griff:** Neue Handgegenstände brauchen nur einen Stiel an der Greifstelle. `measureGrip` misst seine Dicke, `solveGrip`
  (`hands_grip.ts`) schließt die Finger bis zur Berührung. Sonderfälle wie Becher oder Buch stehen in `itemHandPose`.
- **Bewegliches Teil:** In der Bauroutine mit `bs.swing.patch(name, ...)` ein Netz aus Spalten und Reihen anmelden (Ruhelage je
  Knoten, Steifigkeit, Luft, Dämpfung) und die Punkte der Geometrie mit `swingSkin` daran hängen. Den Rest erledigt
  `SwingSim`. Alle Detailstufen müssen dieselben Teile anmelden; je Figur sind zusammen 144 Knochen möglich.
- **Hindernisse** beschreibt `swing_body.ts` (Rumpf, Kopf, Arme, Beine, Schwanz). Was in der Ruhelage anliegt, darf dort liegen.
- **Ansehen:** `dev/motion.html` zeigt Bildfolgen, z. B. `?cloak=cloak_red&act=run&script=stop@0.5&times=0,0.3,0.6,1.5`. Regeln als
  Tests: `tests/look_3_3_bewegung.test.ts`.

### Einrichtung, Requisiten und Gegenstände (seit 3.2)

- **Formen** liefern `goods.ts` (Geschirr, Stoff, Bücher, Kräuter, Speisen), `furniture_parts.ts` (Mauerwerk, gedrechselte Beine,
  Füllungstüren, Beschläge), `outdoor_parts.ts`, `rock_parts.ts` (Blöcke, Säulen, Fels) und `dungeon_parts.ts`, alle in
  `src/engine/builders/`. Jede Funktion gibt eine Geometrie mit eingerechneten Farben zurück und merkt sie sich (`cached`):
  Der Schlüssel muss alles enthalten, was die Form ändert.
- **Gegenstand:** Modell in `itemModel.ts` (Teile aus `item_goods.ts` und `item_wear.ts`), Symbol in `src/ui/iconGoods.ts`. Zwei
  Gegenstände dürfen nicht Form und Farbe des Symbols teilen; `tests/look_3_2_raeume.test.ts` prüft das und baut jeden
  Gegenstand und jeden Raum einmal auf.
- **Waffen** sitzen in `character/weapons.ts` und `character/forge.ts` und gelten für alle drei Detailstufen der Figur.
- **Zeichenreihenfolge:** Innerhalb einer Zelle wird Aufgesetztes vor dem Baukörper gezeichnet (`DRAW_RANK` in `sink.ts`). Große
  Flächen, die etwas Älteres verdecken, deshalb zuerst anlegen.
- **Zweitformen:** `plainForm` erzeugt aus kleinen Teilen (bis 3,2 m, ab 40 Dreiecken) selbsttätig eine einfache und eine grobe Form
  mit Fehlergrenze. Entfernungen stehen in `FORM_RANGE` (`staticlod.ts`). Wo grobe Kanten Licht durch Fugen lassen: `plain: false`.
- **Stollen:** `dungeonSight` blendet Zellen aus, die hinter Fels liegen. Neue Öffnungen brauchen dafür nichts; die Karte genügt.
- **Raumlicht:** Farbe je Atmosphäre in `INTERIOR_AMBIENT` (`engine/world.ts`), Stärke nach Uhrzeit in `SkySystem.interiorLight`.

### Stufen, Treppen und Podeste (begehbare Flächen)

Alles, was wie eine Stufe, ein Podest oder eine Einfassung aussieht, muss auch **begehbar** sein. Sonst läuft die
Figur hindurch oder bleibt hängen.

- **Begehbare Flächen** (`src/world/walk.ts`) sind gedrehte Rechtecke, Scheiben oder Rampen mit einer Oberkante.
  Die Bodenhöhe ist `max(Grund, Flächen)`.
  - Flächen mit `below` liegen unter dem Boden (Treppenschacht) und ersetzen dort den Grund.
  - Flächen mit `handle` gelten nur, solange dieses Objekt sichtbar ist (mit `'!'` davor: solange es unsichtbar ist),
    z. B. das geöffnete Gruftsiegel.
- **Registrieren:** in Buildern `acc.walk(x0, x1, z0, z1, top, { tag, group })`; für Möbel gibt es den Helfer
  `walk(...)` in `furniture.ts`. `steps()` (Eingangsstufen), `stairs`, `stairs_down`, `stairs_up` und
  `platform_step` registrieren ihre Flächen bereits selbst. Eine Stufe darf höchstens 0,45 m höher sein als die
  vorige; höhere Kanten brauchen eine Zwischenstufe.
- **Treppe in ein Obergeschoss:**
  1. Unten das Möbel `stairs` in den Innenraum stellen.
  2. Das Obergeschoss als eigenes `InteriorDef` mit `floorHoles` (Treppenschacht), `entrance: 'none'` und dem Möbel
     `stairs_down` anlegen; die Lage steht in `UPPER_STAIRWELLS`.
  3. In `src/data/world/eichenfurt/index.ts` mit `stairsLink(...)` verbinden. Das erzeugt Spawnpunkte und ein Portal
     mit `stairs: true` und Lauf-Auslösern (`walk.a`/`walk.b`): Wer die Treppe hinaufgeht, wechselt ohne Taste den
     Raum, Taste E geht weiterhin.
- **Prüfen:** `tests/walk.test.ts` schlägt fehl, wenn eine Treppe ins Nichts führt. Der Browser-Test geht jede
  Stufengruppe in jedem Bereich mit der echten Spielphysik hinauf und hinunter (`window.__game.debug.walkTo(x, z)`,
  Übersicht über `debug.walkSurfaces()`). Neue Treppen werden dabei automatisch mitgeprüft.

## Leistung beachten (Detailstufen, Qualitätsprofile)

- **Qualitätsprofile:** Alle Budgets je Grafikstufe stehen in `src/engine/quality.ts`. Dazu gehören
  Pixelverhältnis und Pixelbudget (`maxPixels`), Format des HDR-Ziels, FXAA (MSAA als Einstellung), Schatten (inkl.
  Drosselung `shadowMoveEvery`/`shadowSnap`), Punktlichter, Sichtweite, Detail-, Gebäude-, Baum- und Gras-Reichweiten,
  Figuren-LOD und Partikel. Neue Module lesen ihre Werte über `qualityProfile(q)` und legen keine eigenen Tabellen an.
- **Statische Geometrie:** Builder geben Teile an den `GeometrySink`. Er führt sie je Material zu einer indizierten
  Charge zusammen, sortiert nach 16-m-Zellen, und zeichnet nur sichtbare Zellen (`staticlod.ts`). Mit
  `sink.add(geo, mat, matrix, { detail })` legst du fest, bis wohin ein Teil sichtbar ist:

  | `detail` | sichtbar bis | Schatten |
  |---|---|---|
  | `'core'` (Standard) | immer | ja |
  | `'near'` | `buildingLodDistance` | ja |
  | `'detail'` | `detailDistance` | nur nah |
  | `'fine'` | ≈ 40 m | nie |

  Kleine Teile stuft der Sink automatisch nach Größe herab. Leuchtende Materialien bleiben immer Kern.
- **Bewegliches** (Türflügel, Deckel, Wasserrad, Boot) kommt nicht in den Sink. Solche Objekte heißen
  `door`/`lid`/`leaf` oder tragen `userData.dynamic = true`; sonst werden ihre Matrizen eingefroren und sie bewegen
  sich nicht mehr.
- **Vegetation:** Bäume haben drei Stufen (voll, vereinfacht, Impostor ab `treeLod1`, siehe `nature/impostor.ts`).
  Neue Arten brauchen `fine`/`lod0`/`lod1`-Geometrien und eine Schattenform (`shadow`, `shadowFar`; siehe `TreeGeo` in
  `nature/trees.ts`); den Impostor erzeugt das Spiel automatisch. Laub besteht aus Blattkarten (`nature/leaves.ts`).
- **Tiere:** `animals/models.ts` beschreibt jedes Tier als Gliedmaßen mit Radien über einem Skelett (`implicit.ts`
  formt daraus eine geschlossene Haut). Eine neue Art braucht Form, Fell (`material.ts`) und Gang (`rig.ts`). Die
  Fernform entsteht beim Laden, die feine danach in Zeitscheiben von 3 ms.
- **Felsen:** `rockGeo`, `menhirGeo` und `carvedStoneGeo` in `builders/b2_kit.ts`; `mossy` färbt Oberseiten moosig.
- **Stoff auf den Schultern** (Umhang, Gugel) nimmt Form und Skin-Gewichte aus `shoulderDrape`/`drapeSkin`
  (`character/body_section.ts`), damit der Ärmel nicht durchsticht (`tests/umhang.test.ts`).
- **Figuren und Kreaturen:** Die Animationsrate sinkt mit der Entfernung, ab `characterHideDistance` werden sie
  ausgeblendet (`character/lod.ts`); Tagesablauf und Simulation laufen weiter. Schatten werfen sie über einen
  einfachen Stellvertreter.
- **Detailstufen der Figuren:** `CharacterModel` baut je Figur bis zu drei Geometrien am selben Skelett
  (`setDetailTier(0|1|2)`; fein erst bei Bedarf). Alle Bauteile lesen `mb.detail` (0 fern ≤ 3 k, 1 mittel ≤ 12 k,
  2 fein ≤ 56 k Dreiecke) – neue Kleidung, Frisuren oder Gegenstände brauchen alle drei Stufen mit gleicher
  Silhouette; `tests/look_f1.test.ts`, `look_f2b.test.ts` und `look_k.test.ts` prüfen Budgets und Umriss.
  Vor jedem Teil `mb.surface = SURF.cloth | skin | hair | leather | metal | wood | …` setzen: Der Oberflächenkanal
  steuert Feinstruktur, Rauheit und Glanz im gemeinsamen Material (`character/materials.ts`), ohne neue Drawcalls.
  Gemalte Glanzlichter (Augen) gehören in die Leuchtgruppe mit `SURF.glint` – sie folgen dem Umgebungslicht.
- **Feine Stufe vorbauen:** `CharacterModel.prebuildStep(2, ms)` baut die feine Geometrie in Teilschritten über
  mehrere Bilder; `npcs.ts` startet das für Bewohner, die bald fein werden, und für mögliche Gesprächspartner.
  Wer neue Figurentypen anlegt, sollte denselben Weg nutzen statt `setDetailTier(2)` am Stück aufzurufen.
- **Materialvarianten:** Fein dargestellte Figuren nutzen die vollen Oberflächen-Materialien, mittlere und ferne die
  vereinfachte Variante; beide werden beim Laden vorkompiliert (`warmupMesh`). Wie viele Bewohner gleichzeitig fein
  sein dürfen, regelt `characterDetailMax` in `quality.ts`.
- **Wenige Materialwechsel (Onboard-Grafik):** Jeder Materialwechsel kostet beim Zeichnen das Hochladen aller
  Uniforms (gemessen auf Intel Iris 5100: ≈ 0,1 ms CPU je Wechsel). Deshalb gilt:
  - Alle Figuren teilen sich je Stufe EINEN Materialsatz (`sharedCharacterMaterials`), Kreaturen je Art und
    Tönungsstufe. Nie Eigenschaften eines Figuren-/Kreaturenmaterials pro Exemplar ändern – Hervorhebung nur über
    `setHighlight` (die hervorgehobene Figur bekommt dafür kurz einen eigenen Satz).
  - Statische Teile mit einfachen Materialien (undurchsichtig, ohne Leuchten, Rauheit ≥ 0,45, Metall ≤ 0,5,
    Bibliothekstextur oder ohne Textur) landen automatisch im **Bau-Atlas** (`builders/atlas.ts`): ein Material
    für alle, Textur als Ebene eines Texturfelds, Farbe/Rauheit/Relief je Vertex. Neue Bautexturen gehören deshalb
    in die Materialbibliothek (`texturePairs`), nicht als Einzeltextur in einen Builder. Leuchtendes, Glas, Wasser,
    Schrift und Laub behalten eigene Materialien.
- **Feste Lichterzahl:** Keine `PointLight`s zur Laufzeit hinzufügen, entfernen oder ein-/ausblenden – jede
  Änderung der Lichterzahl übersetzt alle beleuchteten Shader neu. Eigene Lichter laufen über
  `world.lightPool.setOverride('key' | 'orb' | 'lantern', pos, stärke, farbe, reichweite)`; sie belegen die letzten
  Plätze des Pools.
- **Kleinkram aus der Ferne:** Handles mit `pk.`, `chest.`, `read.`, `rune.`, `ruin.`, `herb.`, `special.` oder `trap.`
  (Radius ≤ 3 m, keine Türen/Tore/Brunnen) fallen jenseits von `detailDistance` aus Bild und Schattenkarte
  (über `layers`, die Sichtbarkeit bleibt der Spiellogik).
- **Ausgeblendetes kostet nichts:** Unsichtbare Teilbäume der Welt-Szene, der Bewohner und der Kreaturen werden in
  `updateMatrixWorld` übersprungen (`matrixSkip.ts`) und beim Einblenden vollständig erneuert. Logik, die Matrizen
  ausgeblendeter Objekte braucht, ruft `updateWorldMatrix(true, false)` bzw. `getWorldPosition` auf.
- **Kantenglättung:** Standard ist FXAA auf allen Stufen mit Nachbearbeitung; 4× MSAA nur über die Einstellung
  `msaa` (Hoch, niedrige Pixeldichte).
- **Automatik:** `classifyGpu` (`perf/gpu.ts`) wählt die Startstufe (unbekannte Grafik: Mittel) und eine Obergrenze;
  `AutoRaise` (`perf/autoRaise.ts`) hebt bei gemessener GPU-Reserve um eine Stufe an (nur mit GPU-Zeitmessung,
  Bewährungszeit, nach jeder Absenkung gesperrt). Die dynamische Auflösung senkt nur, wenn die GPU-Zeit nahe am
  Bildbudget liegt; wirkungslose Absenkungen sperren mit wachsender Dauer.
- **Messen:**
  - **Leistungstest** (Einstellungen → Grafik → „Leistungstest – Starten“, nur im Hauptmenü): sechs Szenen bei fester
    Zeichenfläche 1920×1080, GPU-Zeit (falls verfügbar), CPU-Zeit nach Spielteilen, Zeichenaufrufe mit/ohne
    Materialwechsel, Ladeabschnitte; Bericht zum Kopieren. Per Konsole `await window.__game.debug.benchmark({ split:
    true, quality: 'low' })` (mit Kostenaufteilung, Stufe nur für diesen Lauf). Eingebettet (z. B. als Artefakt) startet
    die einbettende Seite ihn mit `postMessage({ type: 'rollberry-bench-run', opts })` und erhält den Bericht als
    `{ type: 'rollberry-bench', text, report }`.
  - Im Spiel liefert `window.__game.debug.perf(true)` Bildabstand, Update-/Renderzeit, Drawcalls und Dreiecke.
  - Der Prüfstand `dev/perf.html` misst reproduzierbar je Ansicht.
  - `?quality=low|medium|high` in der Adresse gibt die Startstufe vor.

### Robustheit (Pflichtmechaniken)

- **Neue Einstellungen** immer in `sanitizeSettings` (`src/settings.ts`) mit Vorgabe aufnehmen – alte Spielstände
  und Einstellungen ohne das Feld müssen weiter laden. Oberflächengröße nur aus `UI_SCALES` (wirkt über die
  CSS-Variable `--ui-user`, zusammen mit der automatischen `--ui-zoom` als `--ui-k`; Layoutmaße in `var(--vw)`).
- **Spielstand-Vorschaubilder** liegen unter `eichenfurt.thumb.<slot>` getrennt vom Spielstand (`SaveStore.setThumb`,
  höchstens 60 KB, nur `data:image/…`); sie entstehen direkt nach dem Zeichnen des nächsten Bildes nach einem
  erfolgreichen Speichern (`Game.captureThumb`).
- **Spielfigur ausblenden:** `CharacterModel.setFade(k)` nutzt einen eigenen Materialsatz mit Alpha-Hash (gerasterte
  Transparenz, kein Sortieren); `fadeWarmupMeshes()` beim Vorkompilieren mitgeben, sonst ruckelt der erste Einsatz.
- **Bildrate:** Die Begrenzung (`perf/frameLimiter.ts`) wertet nur Bilder mit vollem Bedarf. Eigene Messläufe
  stellen sie mit `graphics.setFrameLimit('off')` ab (der Leistungstest tut das selbst) und danach zurück.
- **Kein Zeichnen, solange `graphics.contextLost` oder `graphics.hold` gilt.** Wer GPU-Objekte selbst verwaltet
  (eigene Renderziele, Abfragen), baut sie in `graphics.onContextRestored` neu auf; three.js lädt Geometrien und
  Texturen selbst neu hoch. Prüfen: `window.__game.debug.loseContext(1500)` verliert den Kontext und holt ihn nach
  1,5 s zurück.
- **Spielstände:** Wer einen neuen Weg ins Spiel baut (z. B. „Spielstand aus der Cloud“), ruft vor dem Lesen
  `takeOver()` auf – sonst liest der Tab womöglich einen Stand, den ein anderer Tab gleich überschreibt.
  Automatisches Speichern läuft über `autosave()`; ein ruhender Tab (`yielded`) speichert nicht.
- **Sicherer Start** (`src/launchGuard.ts`): Die Markierung gilt bis zum Hauptmenü als „lädt“. Wer den Start
  verlängert (zusätzliche Ladeabschnitte), muss nichts tun; wer Abstürze absichtlich provoziert (Tests), löscht
  `localStorage['eichenfurt.launch']`, sonst startet der nächste Lauf abgesichert.

## Eine neue Region hinzufügen

1. Ordner `src/data/world/<region>/` nach dem Muster von `eichenfurt/` anlegen; alle IDs mit eigenem Präfix.
2. Region in `REGIONS` (`src/data/world/index.ts`) eintragen.
3. Übergang: ein `PortalDef`, dessen Seiten in verschiedenen Regionen liegen. Beim Durchschreiten lädt das Spiel
   die Zielregion (Ladebildschirm) und platziert die Figur am Spawnpunkt.
4. Bewohner, Gruppen und Tierleben werden pro Region aufgebaut.

## Händler hinzufügen

`src/data/merchants.ts` → `MERCHANTS`: Sortiment (`stock`), Händlergold, `sellMarkup ≥ 1`, `buyRate ≤ 0.5`,
angekaufte Kategorien/Gegenstände und optionale `flagModifiers` (z. B. Rabatt nach einer Quest oder für einen
Hintergrund). Die Preisinvarianten prüft `tests/trade.test.ts` automatisch für alle Händler.

## Zentrale Konfiguration

`src/config.ts`: Startgold, Rucksackplätze, Stapelgröße, Zeitfaktor, Sonnenauf-/-untergang, Geh-/Laufgeschwindigkeit,
Ausdauer, Fluch, Ohnmacht, Kamera, Interaktionsreichweite, Autospeicher-Intervall, Handelsgrenzen und `hero`
(EP-Tabelle, Leben, Schutz, Schleichen, Schwierigkeitsfaktoren der Gefahren). Grafikbudgets: `src/engine/quality.ts`.
Wetter: `src/engine/ambient/weather.ts`.
