import type { ChestDef, InteriorDef, InteriorFurniture, LocationDef, NavNodeDef, PickupDef, SpawnDef, SpecialDef, Vec2 } from '../../types';

/**
 * Alter Silberstollen (Bereich `eichenfurt.mine`): Dungeon aus einer ASCII-Karte (Zelle 2 m, 70 × 50 m).
 * Zeichenlegende siehe `src/world/dungeon.ts`. Zeile 0 = Norden, der Eingang liegt im Süden.
 *
 * Erkundungsreihenfolge (Zonen): Eingangsstollen → Kreuzung → Spinnenhöhle (West) bzw. Brüchiger Gang →
 * Wachstube → Gefangenenzellen / Goblinbau → Krummzahns Halle (Ost). Abkürzung über den Schmalen Grat
 * (Balken über den Abgrund). Vom Eingangsstollen zweigt der eingestürzte Seitenstollen zur Schatzkammer ab.
 */
export const MINE_ID = 'mine';
export const MINE_AREA = 'eichenfurt.mine';

const MAP = [
  '###################################', //  0
  '####.w.######T..T#####.g.#..#######', //  1  Zellen · Wachstube · Goblinbau
  '###T....T##.......###T.....g.######', //  2
  '##............B..........B....#####', //  3
  '##.....####T.....g...#.......T#####', //  4
  '####..######.g...#####..g#...######', //  5
  '##############+.#######g.#..g.#####', //  6
  '##############.r###########...#####', //  7  Brüchiger Gang · Gang zur Halle
  '###.~.########+#############..#####', //  8
  '##.w..m#######r.###########.....T##', //  9
  '#m..w..r#######+#####^####T.g.....#', // 10  Spinnenhöhle · Abgrund · Krummzahns Halle
  '#..w.#..#####....###^^####...B....#', // 11
  '#mw....wm##.T...+..T^^T.##........#', // 12
  '#.............======--...........T#', // 13  Kreuzung · Schmaler Grat (Balken) · Sims
  '#..w....###.+.=.....^^...#.g...g..#', // 14
  '##m..#w.####..=.T###^^.m##...B...##', // 15
  '##.~w...#####.=.####^#######...r###', // 16
  '###...m######.H####################', // 17
  '###m.w#######.=T#######ssm###sss###', // 18  Eingangsstollen · Vorkammer · Schatzkammer
  '####...######~=.######sssss#smsss##', // 19
  '#####..#######==m=Or..sssssWsssss##', // 20  eingestürzter Seitenstollen (Felsbrocken O, Mauer W)
  '##############=T######sssss#ssmsm##', // 21
  '##############H########sms###sss###', // 22
  '##############E####################', // 23  Eingang (Tor)
  '##############>####################', // 24
];

const CELL = 2;
const COLS = MAP[0].length;
const ROWS = MAP.length;

/** Lokale Koordinate der Zellmitte (Spalte c, Zeile r) plus Versatz in Metern */
export function mineCell(c: number, r: number, dx = 0, dz = 0): Vec2 {
  return [-(COLS * CELL) / 2 + (c + 0.5) * CELL + dx, -(ROWS * CELL) / 2 + (r + 0.5) * CELL + dz];
}
const P = mineCell;

const F = (type: string, pos: Vec2, rot = 0, extra: Partial<InteriorFurniture> = {}): InteriorFurniture => ({ type, pos, rot, ...extra });

export const MINE: InteriorDef = {
  id: MINE_ID,
  name: 'Alter Silberstollen',
  size: [COLS * CELL, ROWS * CELL],
  height: 3.2,
  floor: 'dirt',
  walls: 'cave',
  ambient: 'mine',
  windows: [],
  lights: [],
  dungeon: {
    cell: CELL,
    map: MAP,
    ceiling: 3.2,
    zones: [
      { name: 'Eingangsstollen', rect: [13, 17, 15, 23] },
      { name: 'Kreuzung', rect: [9, 11, 19, 16] },
      { name: 'Spinnenhöhle', rect: [1, 8, 8, 20] },
      { name: 'Schmaler Grat', rect: [18, 10, 24, 16] },
      { name: 'Wachstube', rect: [11, 1, 18, 7] },
      { name: 'Gefangenenzellen', rect: [2, 1, 10, 5] },
      { name: 'Goblinbau', rect: [19, 1, 29, 8] },
      { name: 'Eingestürzter Stollen', rect: [15, 19, 21, 21] },
      { name: 'Schatzkammer der Zwerge', rect: [22, 18, 32, 22] },
      { name: 'Krummzahns Halle', rect: [25, 9, 33, 16] },
      { name: 'Brüchiger Gang', rect: [14, 7, 15, 10] },
    ],
  },
  furniture: [
    // Eingangsstollen: umgestürzte Lore, Kisten, abgenagte Knochen
    F('mine_cart', P(13, 18, 0.1, 0.4), 0.5, { variant: 1 }),
    F('crate', P(13, 17, -0.2, -0.3), 0.3, { scale: 0.8 }),
    F('bones', P(15, 21, -0.1, 0.2), 0, { variant: 1 }),
    F('sack', P(13, 19, 0.3, 0.6), 0.6),
    // Kreuzung: beladene Lore vor dem Abgrund, Vorräte der Bergleute
    F('mine_cart', P(17, 13), Math.PI / 2, { variant: 2 }),
    F('crate', P(11, 12, -0.3, -0.4), 0.2),
    F('barrel', P(11, 13, -0.4, 0.5)),
    F('sack', P(12, 12, 0.1, -0.5), 0.4),
    F('pickaxe', P(15, 15, 0.6, 0.3), 1.9),
    // Spinnenhöhle: tote Bergleute, Kokons, Knochen
    F('dead_miner', P(4, 19, 0.4, 0.2), 1.2),
    F('dead_miner', P(5, 20, 0.6, 0.2), -2.2, { variant: 1 }),
    F('web_cocoon', P(2, 10, -0.2, 0)),
    F('web_cocoon', P(7, 16, 0.3, 0.2), 0, { variant: 1 }),
    F('web_cocoon', P(3, 18, -0.2, 0.3)),
    F('bones', P(3, 13, 0.2, -0.6)),
    F('bones', P(6, 11, 0.2, 0.3), 0, { variant: 1 }),
    F('pickaxe', P(5, 19, 0.2, 0.8), 0.4),
    F('lantern_broken', P(4, 19, -0.4, -0.5), 0.9),
    // Wachstube: Tisch mit Bänken, Waffenständer, Fässer, Schlaffelle
    F('table', P(16, 2, 0, 0.3), 0),
    F('bench', P(16, 2, 0, -0.45), 0),
    F('bench', P(16, 2, 0, 1.25), Math.PI),
    F('mug_set', P(16, 2, -0.3, 0.3), 0, { y: 0.78 }),
    F('weapon_rack', P(15, 1, 0, -0.55), 0),
    F('barrel', P(17, 2, 0.4, -0.4)),
    F('barrel', P(17, 3, 0.6, 0.0), 0, { variant: 1 }),
    F('crate', P(12, 2, -0.1, -0.4), 0.3),
    F('sleeping_fur', P(12, 5, 0.1, 0), 0.3),
    F('sleeping_fur', P(11, 3, -0.3, 0.4), 1.4, { variant: 1 }),
    // Gefangenenzellen: Ketten, Eimer, Knochen, Hocker des Wächters
    F('chains', P(5, 1, 0, -0.85), 0),
    F('chains', P(3, 2, 0, -0.85), 0, { variant: 1 }),
    F('bucket', P(4, 4, 0.2, 0.3)),
    F('stool', P(6, 3, 0.4, 0.5), 0.4),
    F('bones', P(6, 4, 0.2, 0.2)),
    // Goblinbau: Schlaffelle, Totem, Vorräte, Unrat
    F('sleeping_fur', P(22, 2, 0, 0), 0.3),
    F('sleeping_fur', P(24, 1, 0.2, -0.2), -0.2, { variant: 1 }),
    F('sleeping_fur', P(28, 3, 0.2, -0.2), 1.6),
    F('sleeping_fur', P(24, 5, 0.3, 0), 2.6, { variant: 1 }),
    F('goblin_totem', P(27, 5, 0.2, 0.2), -0.6),
    F('crate', P(28, 4, 0.5, 0.5), 0.5, { scale: 0.85 }),
    F('sack', P(28, 5, 0.3, -0.1), 0.2),
    F('bones', P(26, 2, 0, 0.3), 0, { variant: 1 }),
    F('cooking_pot', P(25, 4, 0, 0.1)),
    // Krummzahns Halle: Thron, Beutehaufen, Standarten, Vorräte
    F('throne', P(33, 12, 0.4, 0.4), -Math.PI / 2),
    F('loot_pile', P(33, 10, 0.2, -0.1), -0.4),
    F('loot_pile', P(32, 15, 0.2, 0.2), 0.8, { variant: 1 }),
    F('goblin_banner', P(32, 11, 0.6, -0.7), -Math.PI / 2),
    F('goblin_banner', P(32, 13, 0.6, 0.9), -Math.PI / 2, { variant: 1 }),
    F('sleeping_fur', P(30, 15, 0.4, 0.3), 0.9, { variant: 2 }),
    F('bones', P(27, 12, 0, 0.4)),
    F('bones', P(30, 10, 0.3, -0.3), 0, { variant: 1 }),
    F('crate', P(27, 15, -0.2, 0.3), 0.6),
    F('barrel', P(28, 16, -0.3, 0.4)),
    F('weapon_rack', P(27, 9, 0, -0.55), 0),
    // Vorkammer und Schatzkammer der Zwerge
    F('dwarf_statue', P(26, 19, 0.3, -0.2), -Math.PI / 2),
    F('dwarf_statue', P(26, 21, 0.3, 0.2), -Math.PI / 2, { variant: 1 }),
    F('pillar_square', P(23, 19, 0.5, 0.5)),
    F('pillar_square', P(23, 21, 0.5, -0.5)),
    F('rubble', P(22, 20, -0.2, 0.6), 0, { scale: 0.6 }),
    F('loot_pile', P(31, 19, 0, -0.2), 0.3, { variant: 2 }),
    F('urn', P(29, 22, -0.3, -0.2)),
    F('urn', P(31, 22, 0.3, -0.2), 0, { variant: 1 }),
    F('dwarf_statue', P(30, 18, 0, -0.4), 0, { variant: 2 }),
  ],
};

// ───────────────────────────── Weltobjekte im Stollen ─────────────────────────────

const A = MINE_AREA;

export const MINE_CHESTS: ChestDef[] = [
  { id: 'chest.mine_ledge', name: 'Vergessene Erzkiste', area: A, pos: P(22, 15, 0.3, 0.2), rot: Math.PI, model: 'crate', contents: [{ id: 'silver_ore', qty: 3 }, { id: 'scroll_cure_wounds', qty: 1 }] },
  {
    id: 'chest.mine_warren', name: 'Krumme Goblintruhe', area: A, pos: P(23, 6, 0.5, 0.4), rot: Math.PI, model: 'chest',
    lock: { breakKraft: 3 },
    contents: [{ id: 'old_coin', qty: 6 }, { id: 'potion_heal', qty: 1 }, { id: 'scimitar', qty: 1 }],
  },
  {
    id: 'chest.mine_vault', name: 'Eisenbeschlagene Zwergentruhe', area: A, pos: P(32, 20, 0.6, 0), rot: -Math.PI / 2, model: 'chest',
    lock: { breakKraft: 5, tinker: true },
    contents: [{ id: 'sword_moonsilver', qty: 1 }, { id: 'amulet_protection', qty: 1 }, { id: 'silver_ore', qty: 4 }, { id: 'old_coin', qty: 10 }],
  },
  { id: 'chest.mine_boss', name: 'Krummzahns Beutetruhe', area: A, pos: P(33, 14, 0.2, 0), rot: -Math.PI / 2, model: 'chest', contents: [{ id: 'old_coin', qty: 8 }, { id: 'boots_elven', qty: 1 }, { id: 'potion_heal', qty: 2 }] },
];

export const MINE_PICKUPS: PickupDef[] = [
  { id: 'pk.mine_spider_ore', item: 'silver_ore', qty: 2, area: A, pos: P(5, 19, -0.4, -0.5) },
  { id: 'pk.mine_spider_potion', item: 'potion_heal_small', qty: 1, area: A, pos: P(5, 20, -0.2, -0.4) },
  { id: 'pk.mine_spider_hidden', item: 'gem_amber', qty: 1, area: A, pos: P(2, 16, -0.4, 0.3), hidden: true },
  { id: 'pk.mine_spider_hidden_coins', item: 'old_coin', qty: 3, area: A, pos: P(1, 13, -0.3, 0.2), hidden: true },
];

export const MINE_SPECIALS: SpecialDef[] = [
  {
    id: 'chk.mine_beam', kind: 'check', model: 'beam', area: A, pos: P(19, 13, 0.4, 0), rot: Math.PI / 2,
    label: 'Über den Balken balancieren',
    action: {
      id: 'chk.mine_beam',
      prompt: 'Über den morschen Balken balancieren',
      ways: [
        { requires: [{ stat: 'geschick', min: 3 }], label: '[Geschick 3]' },
        { requires: [{ hasAbility: 'misty_step' }], label: '[Nebelschritt]', text: 'Du siehst dir die andere Seite genau an, atmest aus – und trittst durch einen Hauch aus Nebel hinüber. Der Balken knarrt nicht einmal.' },
      ],
      successText: 'Mit ausgebreiteten Armen tastest du dich über den knarrenden Balken. Unter dir gähnt die Schwärze – dann hast du festen Fels unter den Füßen.',
      blockedText: 'Der Balken ist morsch und schmal, darunter gähnt die Schwärze. Ohne sicheren Tritt (Geschick 3) oder einen Zauber, der dich hinüberträgt, wagst du dich nicht hinauf. Der lange Weg durch die Wachstube führt auch zu Krummzahns Halle.',
      effects: [{ type: 'setFlag', flag: 'mine.beam_crossed' }],
      repeatable: true,
    },
  },
  {
    id: 'chk.mine_boulder', kind: 'check', model: 'boulder', area: A, pos: P(18, 20), rot: Math.PI / 2,
    label: 'Felsbrocken beiseiteschieben',
    action: {
      id: 'chk.mine_boulder',
      prompt: 'Den Felsbrocken beiseiteschieben',
      ways: [
        { requires: [{ stat: 'kraft', min: 4 }], label: '[Kraft 4]' },
        { requires: [{ talent: 'steinkunde' }], label: '[Steinkunde]', text: 'Du klopfst den Brocken ab und findest ihn: den lockeren Keilstein, der das Ganze hält. Ein Ruck – und der Brocken kippt polternd zur Seite. Der Weg ist frei.' },
        { requires: [{ visited: 'dlg.thorgrim.mine_vault' }], label: '[Thorgrims Rat]', text: 'Thorgrims Worte im Ohr suchst du nach dem Keilstein, der den Brocken hält – da, schief eingeklemmt am Fuß. Du hebelst ihn mit dem Absatz heraus, und der Brocken kippt polternd zur Seite. Der Weg ist frei.' },
      ],
      successText: 'Du stemmst dich mit aller Kraft gegen den Brocken. Knirschend gibt er nach, kippt und zerbricht polternd an der Stollenwand. Der Weg ist frei.',
      blockedText: 'Der Brocken rührt sich keinen Fingerbreit. Mit großer Kraft (Kraft 4) ginge es – oder mit dem Blick eines Steinkundigen für den Keilstein, der ihn hält. Thorgrim, der Schmied, kennt diesen Stollen.',
      effects: [{ type: 'setFlag', flag: 'mine.boulder_moved' }],
      hideAfterSuccess: true,
    },
  },
  {
    id: 'chk.mine_loose_stones', kind: 'check', model: 'loose_stones', area: A, pos: P(27, 20), rot: Math.PI / 2,
    label: 'Mauerwerk untersuchen',
    action: {
      id: 'chk.mine_loose_stones',
      prompt: 'Das sorgfältig gefügte Mauerwerk untersuchen',
      ways: [
        { requires: [{ talent: 'steinkunde' }], label: '[Steinkunde]' },
        { requires: [{ talent: 'spuersinn' }], label: '[Spürsinn]' },
        { requires: [{ talent: 'geschichte' }], label: '[Geschichte]', text: 'Zwergische Mauern, Sippe Silberader – und die verbargen ihre Kammern stets hinter einem Stein mit dem Sippenzeichen. Da: ein eingeritzter Silberfaden. Du drückst ihn hinein, irgendwo klackt ein Riegel, und die Mauer schwenkt nach innen.' },
        { requires: [{ any: [{ visited: 'dlg.till_captive.medicine_ok' }, { visited: 'dlg.till_captive.fed' }, { visited: 'dlg.thorgrim.mine_vault' }] }], label: '[Ein Hinweis]', text: 'Ein Stein, der nicht passt – genau wie man es dir erzählt hat. Du klopfst die Mauer ab, bis es hohl klingt, und drückst. Irgendwo klackt ein Riegel, und ein Teil der Mauer schwenkt knirschend nach innen.' },
      ],
      successText: 'Ein Stein sitzt lockerer als die anderen. Du drückst ihn hinein – irgendwo klackt ein Riegel, und ein Teil der Mauer schwenkt knirschend nach innen. Dahinter glitzert es.',
      blockedText: 'Fugen, Steine, Staub. Die Zwerge haben gründlich gearbeitet – du findest nichts Ungewöhnliches. Ein Steinkundiger oder ein scharfes Auge fände vielleicht mehr. Oder jemand hat schon einmal gehört, wo es hier hohl klingt …',
      effects: [{ type: 'setFlag', flag: 'mine.vault_found' }],
      hideAfterSuccess: true,
      // erreichbar über den freigeräumten Seitenstollen oder von oben durch den Wetterschacht (q_shaft)
      when: [{ any: [{ flag: 'mine.boulder_moved' }, { flag: 'q_shaft.roped' }] }],
    },
  },
  {
    // Fuß des Wetterschachts in der Nordnische der Vorkammer (q_shaft): Lichtschein von oben; das Seil hängt, sobald
    // es oben festgemacht ist (engine/world.ts AFTER_FLAGS). Der Aufstieg selbst ist portal.mine_shaft.
    id: 'obj.shaft_bottom', kind: 'check', model: 'shaft_bottom', area: A, pos: P(24, 18, 0, -0.1), rot: 0,
    label: 'Lichtschein von oben',
    when: [{ notFlag: 'q_shaft.roped' }],
    action: {
      id: 'obj.shaft_bottom',
      prompt: 'Nach oben sehen',
      ways: [],
      successText: 'Hoch über dir ein heller Fleck, kaum größer als eine Münze. Es zieht kühl herunter und riecht nach Farn und nassem Holz: ein Wetterschacht. Die Wände sind glatt gemauert – ohne Seil kommt hier niemand hinauf.',
      blockedText: 'Ein fahler Lichtschein fällt von der Decke auf einen Kegel aus Schutt und altem Laub.',
      repeatable: true,
      xp: 0,
    },
  },
  {
    // q_year: Schichtkerben der Sippe Silberader an der Südwand der Vorkammer – zählen kann sie jeder, die
    // Runenzeile darunter liest Thorwall (dialogs/thorwall.ts)
    id: 'chk.shift_marks', kind: 'check', model: 'tally_wall', area: A, pos: P(23, 22, 0.35, 0.6), rot: 0,
    label: 'Kerben in der Mauer',
    action: {
      id: 'chk.shift_marks',
      prompt: 'Die Kerben zählen',
      ways: [],
      successText: 'Zwölf Reihen, in jeder dreißig Kerben, sauber mit dem Meißel gesetzt – ein Zählwerk, je Tag ein Schlag, je Reihe ein Mond. Unter jeder Reihe steht dasselbe kleine Zeichen: ein Hocker mit drei Beinen. In der zwölften Reihe werden die Kerben flacher, als hätte jemand leiser geschlagen. Darunter eine Zeile Zwergenrunen. Du zeichnest sie ab, Strich für Strich.',
      blockedText: 'In eine behauene Platte sind Reihen von Kerben geschlagen, darunter eine Zeile Runen.',
      effects: [{ type: 'setFlag', flag: 'q_year.marks' }],
      hideAfterSuccess: false,
      xp: 20,
    },
  },
  {
    // Sternenherz (Hauptgeschichte q_main): Entscheidung über den gewählten Weg – jeder Weg setzt sein Ende-Flag.
    // Vorbereitet wird im Dorf (dialogs/mainStory.ts); wer mehrere Wege vorbereitet hat, wählt hier.
    id: 'main.star_heart', kind: 'check', model: 'star_heart', area: A, pos: P(28, 19, -0.15, -0.25), rot: 0.5,
    label: 'Das Sternenherz',
    action: {
      id: 'main.star_heart',
      prompt: 'Das Sternenherz zur Ruhe bringen',
      ways: [
        {
          requires: [{ hasItem: 'dawn_candle' }], label: '[Morgenlicht: Elinors Kerze]',
          text: 'Du stellst die Kerze dicht vor das Leuchten und sprichst – leise, ruhig, über nichts Besonderes. Die Flamme wird golden, das blaue Summen langsamer. Dann atmet der Kristall einmal aus wie ein Kind, das endlich schläft.',
          effects: [{ type: 'takeItem', item: 'dawn_candle' }, { type: 'setFlag', flag: 'main.end.dawn' }],
        },
        {
          requires: [{ hasItem: 'dwarf_wedges' }], label: '[Mauer: Thorgrims Keile]',
          text: 'Von unten nach oben, jeden nur einmal. Mit dem sechsten Keil schließt sich die Ader wie ein Mund. Das Summen bricht ab – so plötzlich, dass dir die Stille in den Ohren klingt.',
          effects: [{ type: 'takeItem', item: 'dwarf_wedges' }, { type: 'setFlag', flag: 'main.end.sealed' }],
        },
        {
          requires: [{ hasItem: 'lead_casket' }], label: '[Handel: Vex’ Bleikassette]',
          text: 'Der Kristall löst sich leichter aus dem Silber, als er sollte – als hätte er darauf gewartet. In der Kassette verstummt er sofort. Sie ist jetzt noch schwerer.',
          effects: [{ type: 'takeItem', item: 'lead_casket' }, { type: 'setFlag', flag: 'main.end.sold' }],
        },
        {
          requires: [{ flag: 'thorwall.vigil_ready' }], label: '[Wache: die Sieben vom Feuer]',
          text: 'Du setzt dich vor das Leuchten und tust nichts. Nach einer Weile kommen Schritte den Stollen herunter: Allanon. Er nimmt dir wortlos die Laterne ab und deinen Platz. Sieben Nächte, sieben Wachen; die achte ist deine. In ihr wird das Summen langsamer, bis du nicht mehr sagen kannst, wann es aufgehört hat.',
          effects: [{ type: 'setFlag', flag: 'main.end.vigil' }],
        },
        {
          requires: [{ flag: 'main.keeper_ready' }], label: '[Hüter: dein eigener Stern]',
          text: 'Dein Amulett wird warm, zum ersten Mal. Das Sternenherz antwortet, heller und heller – dann zieht das Licht wie ein Faden durch die Kammer zu dir und ist fort. Dir ist nicht kalt.',
          effects: [{ type: 'setFlag', flag: 'main.end.keeper' }],
        },
      ],
      successText: 'In der Schatzkammer ist es still. Zum ersten Mal seit dreihundert Jahren singt das Silber nicht mehr.',
      blockedText: 'Eine Stufe aus blauem Kristall wächst hier aus der Silberader und summt, dass dir die Zähne klingen. Mit bloßen Händen richtest du nichts aus – jemand im Dorf oder am Feuer der Gefährten muss wissen, wie man einen Stern zur Ruhe bringt.',
      effects: [{ type: 'setFlag', flag: 'main.heart_resting' }, { type: 'sound', id: 'seal_open' }],
      hideAfterSuccess: true,
      channel: { seconds: 5, text: 'Du trittst an das Sternenherz …' },
      xp: 60,
    },
  },
  {
    // Netzsperre im einzigen Zugang zur Spinnenhöhle (SPEC_WELT §5.3) – Funkenflug/Drachenodem/Funkenpulver im Kegel
    // lösen sie im Spiel ebenfalls aus
    id: 'mine.webs', kind: 'check', model: 'webs', area: A, pos: P(9, 13), rot: Math.PI / 2,
    label: 'Spinnennetze',
    action: {
      id: 'chk.mine_webs',
      prompt: 'Die Spinnennetze verbrennen',
      ways: [
        { requires: [{ hasAbility: 'sparks' }], label: '[Funkenflug/Drachenodem]' },
        { requires: [{ race: 'tiefling' }], label: '[Tiefling]', text: 'Du legst die Hand an die klebrigen Fäden und lässt die Glut in deinem Blut aufsteigen. Die Netze schrumpeln, glimmen und vergehen in einem Regen aus Funken – dir selbst versengt es nicht einmal die Fingerspitzen.' },
        { requires: [{ hasItem: 'torch' }], label: '[Fackel]', text: 'Du hältst die Fackel an die Netze. Die Fäden fangen zischend Feuer, die Flammen laufen wie eine Zündschnur nach oben, und tief in der Höhle huschen knisternd viele Beine davon.' },
        { requires: [{ hasItem: 'spark_powder' }], label: '[Funkenpulver]', text: 'Eine Prise Funkenpulver auf die Fäden, ein Funke aus dem Feuerstein – mit einem Fauchen gehen die Netze in Flammen auf. Tief in der Höhle huschen knisternd viele Beine davon.' },
      ],
      successText: 'Ein Funkenregen, ein Fauchen – die Spinnennetze lodern auf und vergehen in Rauch und Asche. Der Weg in die Seitenhöhle ist frei, und tief drinnen huschen knisternd viele Beine davon.',
      blockedText: 'Dicke, klebrige Netze versperren den Durchgang zur Seitenhöhle. Mit bloßen Händen kommst du nicht hindurch – aber Spinnweben brennen wie Zunder: eine Fackel (bei Oswin), Funkenpulver oder ein Funke aus eigener Kraft.',
      effects: [{ type: 'setFlag', flag: 'mine.webs_burned' }],
      hideAfterSuccess: true,
    },
  },
  {
    id: 'mine.cage', kind: 'cage', area: A, pos: P(2, 3, 0.6, 1.0), rot: Math.PI / 2,
    label: 'Käfig öffnen',
    lock: { key: 'cage_key', breakKraft: 5 },
    effects: [{ type: 'setFlag', flag: 'till.freed' }],
  },
];

export const MINE_SPAWNS: SpawnDef[] = [
  { id: 'spawn.mine_entry', area: A, pos: P(14, 22, 0, -0.4), yaw: Math.PI },
  { id: 'spawn.mine_beam_near', area: A, pos: P(18, 13, 0, 0.4), yaw: Math.PI / 2 },
  { id: 'spawn.mine_beam_far', area: A, pos: P(22, 13, 0.2, 0), yaw: Math.PI / 2 },
  // Fuß des Wetterschachts (q_shaft): Blick in die Vorkammer
  { id: 'spawn.mine_shaft', area: A, pos: P(24, 18, 0, 0.75), yaw: 0 },
];

/** Fuß des Wetterschachts in der Vorkammer (Seite b von portal.mine_shaft) */
export const MINE_SHAFT_INSIDE = { pos: P(24, 18, 0, -0.1), yaw: 0 };

/** Portalseite im Stollen (vor dem Gittertor) */
export const MINE_PORTAL_INSIDE = { pos: P(14, 23, 0, 0.4), yaw: 0 };

export const MINE_LOCATIONS: LocationDef[] = [
  { id: 'loc.mine_cells', name: 'Gefangenenzellen', area: A, pos: P(4, 3), radius: 6 },
  { id: 'loc.mine_hall', name: 'Krummzahns Halle', area: A, pos: P(29, 12, 1, 1), radius: 9 },
  // innere Schatzkammer hinter der Zwergenmauer (Hauptgeschichte: Ziel der Stufe q_main.descend)
  { id: 'loc.mine_vault', name: 'Schatzkammer der Zwerge', area: A, pos: P(30, 20), radius: 4.5 },
];

const n = (id: string, pos: Vec2, yaw?: number, y?: number): NavNodeDef => ({ id, area: A, pos, yaw, y });

/** Navigationsknoten (Türknoten `door.mine.in` wie bei den übrigen Innenräumen, Käfig für den gefangenen Till) */
export const MINE_NAV: NavNodeDef[] = [
  n('door.mine.in', P(14, 22, 0, 0.2), Math.PI),
  n('mine.entry', P(14, 19, -0.2, 0)),
  n('mine.junction', P(14, 13, 0, 1.0)),
  n('mine.passage_s', P(15, 10)),
  n('mine.passage', P(14, 8)),
  n('mine.passage_n', P(14, 7, 0.6, -0.6)),
  n('mine.guard', P(14, 4, 0, 0.2)),
  n('mine.cells_door', P(9, 3, 1, 0)),
  n('mine.cells', P(4, 3, 0.6, 0.4), -Math.PI / 2),
  n('mine.cage', P(2, 3, 0.6, 1.0), Math.PI / 2, 0.42),
  n('mine.warren_w', P(20, 3, 0, 0.2)),
  n('mine.warren', P(24, 3, 0.6, 0.8)),
  n('mine.warren_e', P(28, 5)),
  n('mine.hall', P(28, 13)),
];
