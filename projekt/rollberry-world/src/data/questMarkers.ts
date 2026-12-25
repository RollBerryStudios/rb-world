import type { Condition, Vec2 } from './types';

/** Ziel einer Markierung: npc → aktuelle Position des Bewohners (bzw. des Gebäudes/Eingangs, in dem er sich aufhält),
 * location → Ort aus der Region, pos → feste Weltposition. */
export interface QuestMarker {
  npc?: string;
  location?: string;
  pos?: Vec2;
  label?: string;
}

/** Markierung mit Varianten: Die erste Variante, deren Bedingungen erfüllt sind, ersetzt die Grundmarkierung. */
export interface QuestMarkerDef extends QuestMarker {
  variants?: (QuestMarker & { when: Condition[] })[];
}

/**
 * Zielmarkierungen für Karte und Kompass je Quest-Stufe („questId.stageId“).
 * Die Grundmarkierung (ohne Varianten) ist immer gültig; `resolveQuestMarker` wählt zusätzlich passende Varianten.
 */
export const QUEST_MARKERS: Record<string, QuestMarkerDef> = {
  'q_arrival.find_tavern': { npc: 'berthold', label: 'Berthold im Goldenen Krug' },
  'q_mead.ask_ida': { npc: 'ida', label: 'Ida auf Hof Grünwiese' },
  'q_mead.get_fitting': { npc: 'thorgrim', label: 'Thorgrim, der Schmied' },
  'q_mead.bring_fitting': { npc: 'ida', label: 'Ida' },
  'q_mead.deliver_barrel': { npc: 'berthold', label: 'Berthold im Goldenen Krug' },
  'q_moonwort.collect': { location: 'loc.clearing', label: 'Mondlichtung' },
  'q_moonwort.return': { npc: 'mirella', label: 'Mirella' },
  'q_ruin.investigate': { location: 'loc.ruin', label: 'Alte Warte' },
  'q_ruin.read_tablet': { pos: [123, -130.5], label: 'Steintafel' },
  'q_ruin.open_seal': { pos: [128, -141], label: 'Siegel der Warte' },
  'q_ruin.find_source': { pos: [128, -141], label: 'Gruft der Warte' },
  'q_ruin.decide': { npc: 'elinor', label: 'Schwester Elinor' },
  'q_ruin.report': { npc: 'aldric', label: 'Dorfvorsteher Aldric' },
  'q_letter.deliver': { npc: 'rhogar', label: 'Rhogar an der Brücke' },
  'q_wool.bell': { pos: [-125.5, 50.5], label: 'Schlehenhag westlich der Weide' },
  'q_wool.alma': { npc: 'alma', label: 'Alma bei der Herde' },
  'q_wool.weave': { npc: 'hilde', label: 'Hilde, die Weberin' },
  'q_council.seat': { location: 'loc.camp', label: 'Lager der Gefährten' },
  'q_council.council': { npc: 'thorwall', label: 'Thorwall am Feuer (19:30–21:30 Uhr, wenn alle sieben da sind)' },
  'q_shaft.find': { pos: [-58, -113], label: 'Nordhang über dem Mundloch' },
  'q_shaft.rope': { npc: 'pelaios', label: 'Pelaios' },
  'q_shaft.anchor': { pos: [-58, -113], label: 'Wetterschacht am Nordhang' },
  'q_shaft.tell': { npc: 'milo', label: 'Milo' },
  'q_tracks.read': { location: 'loc.mine', label: 'Mundloch des Silberstollens' },
  'q_tracks.tell': { npc: 'yaevis', label: 'Yaevis' },
  'q_tracks.aldric': { npc: 'aldric', label: 'Dorfvorsteher Aldric' },
  'q_tracks.back': { npc: 'yaevis', label: 'Yaevis' },
  'q_year.sources': {
    location: 'loc.mine',
    label: 'Vorkammer im Silberstollen',
    variants: [
      { when: [{ flag: 'q_year.marks' }, { notFlag: 'thorwall.read_marks' }], npc: 'thorwall', label: 'Thorwall (Runenzeile)' },
      { when: [{ flag: 'q_year.marks' }, { notFlag: 'tibba.year_seen' }], npc: 'tibba', label: 'Tibba' },
      { when: [{ flag: 'q_year.marks' }, { notFlag: 'q_year.ledger' }], pos: [-31, -21], label: 'Ratsbuch im Archiv des Rathauses' },
    ],
  },
  'q_year.answer': { npc: 'lionora', label: 'Lionora' },
  'q_thorwall.joint': { pos: [35.6, 3.3], label: 'Dritte Fuge am Westende der Brücke' },
  'q_thorwall.show': { npc: 'thorwall', label: 'Thorwall' },
  'q_milo.hilde': { npc: 'hilde', label: 'Hilde, die Weberin' },
  'q_milo.brakk': { npc: 'brakk', label: 'Brakk, der Hausierer' },
  'q_milo.second': { npc: 'milo', label: 'Milo' },
  'q_pelaios.pegs': { location: 'loc.camp', label: 'Zelte im Lager der Gefährten' },
  'q_pelaios.report': { npc: 'pelaios', label: 'Pelaios' },
  'q_tibba.see': { location: 'loc.ruin', label: 'Alte Warte' },
  'q_tibba.tell': { npc: 'tibba', label: 'Tibba' },
  'q_tibba.mark': { pos: [128, -130], label: 'Erster Stein am Aufgang zur Alten Warte' },
  'q_tibba.answer': { npc: 'tibba', label: 'Tibba' },
  'q_yaevis.track': { pos: [51.5, 58], label: 'Ostufer südlich des Lagers' },
  'q_yaevis.snare': { pos: [56, 88], label: 'Rand des Südforsts' },
  'q_yaevis.return': { npc: 'yaevis', label: 'Yaevis' },
  'q_lionora.sources': { location: 'loc.village', label: 'Chronik im Rathaus, Steintafel an der Alten Warte' },
  'q_lionora.answer': { npc: 'lionora', label: 'Lionora' },
  'q_allanon.watch': { pos: [-129.4, -5.6], label: 'Wolfspfad an der Weststraße' },
  'q_allanon.talk': { npc: 'allanon', label: 'Allanon' },
  'q_company.meet': { location: 'loc.camp', label: 'Lager der Gefährten (abends am Feuer)' },
  'q_company.fire': { npc: 'thorwall', label: 'Thorwall am Feuer (19:30–21:30 Uhr, wenn alle sieben da sind)' },
  'q_reply.deliver': { npc: 'gundula', label: 'Gundula im Alten Zollhaus' },
  'q_reply.tell': { npc: 'ilvara', label: 'Ilvara am Steinkreis' },
  'q_salt.ask': { npc: 'thorgrim', label: 'Bestellungen im Dorf' },
  'q_salt.report': { npc: 'marek', label: 'Marek am Alten Zollhaus' },
  'q_oath.gather': { npc: 'aldric', label: 'Feuer, Wort und Schrift' },
  'q_oath.renew': { npc: 'ilvara', label: 'Ilvara am Steinkreis' },
  'q_circle.find': { location: 'loc.stonecircle', label: 'Steinkreis im Südforst' },
  'q_circle.rub': { pos: [140, 108], label: 'Mittelstein' },
  'q_circle.read': { npc: 'gundula', label: 'Gundula im Alten Zollhaus' },
  'q_delivery.deliver': { npc: 'thorgrim', label: 'Thorgrim in der Schmiede' },
  'q_coal.gather': { pos: [112, 92], label: 'Birken im Südforst' },
  'q_coal.light': { pos: [120, 60], label: 'Kohlenmeiler' },
  'q_coal.report': { npc: 'ruprecht', label: 'Ruprecht, der Köhler' },

  // ── Heulen am Waldrand ──
  'q_wolves.find_den': {
    pos: [-76, 132],
    label: 'Spuren am Weidezaun',
    variants: [{ when: [{ flag: 'wolves.tracked' }], location: 'loc.wolfden', label: 'Wolfsbau am Westhang' }],
  },
  'q_wolves.deal': { location: 'loc.wolfden', label: 'Wolfsbau am Westhang' },
  'q_wolves.return': { npc: 'ida', label: 'Ida auf Hof Grünwiese' },

  // ── Die Krummzahn-Bande ──
  'q_goblins.find_camp': {
    pos: [80, 2],
    label: 'Überfallener Karren am Ostweg',
    variants: [{ when: [{ flag: 'goblins.tracked' }], location: 'loc.goblin_camp', label: 'Goblinlager im Dämmerwald' }],
  },
  'q_goblins.camp': { location: 'loc.goblin_camp', label: 'Kiste im Goblinlager' },
  'q_goblins.mine': {
    location: 'loc.mine',
    label: 'Alter Silberstollen',
    variants: [
      // Solange man weder Schlüssel hat noch mit Thorgrim über den Stollen gesprochen hat, zeigt die Markierung auf ihn.
      { when: [{ notItem: 'mine_key' }, { notVisited: 'dlg.thorgrim.mine' }], npc: 'thorgrim', label: 'Thorgrim (Schlüssel zum Stollen)' },
    ],
  },
  'q_goblins.report': { npc: 'rhogar', label: 'Rhogar an der Brücke' },

  // ── Verschollen im Stollen ──
  'q_prisoner.search': {
    pos: [80, 2],
    label: 'Überfallener Karren am Ostweg',
    variants: [
      { when: [{ any: [{ flag: 'goblins.mine_known' }, { hasItem: 'goblin_orders' }, { quest: 'q_goblins', stage: ['mine', 'report'] }] }], location: 'loc.mine', label: 'Alter Silberstollen' },
      { when: [{ flag: 'goblins.tracked' }], location: 'loc.goblin_camp', label: 'Goblinlager im Dämmerwald' },
    ],
  },
  'q_prisoner.free': { npc: 'till_captive', label: 'Till im Silberstollen' },
  'q_prisoner.return': { npc: 'oswin', label: 'Oswin im Laden' },

  // ── Ruhelose Gebeine ──
  'q_undead.slay': { location: 'loc.ruin', label: 'Alte Warte (nachts)' },
  // Gebeine im Ruinenhof (Sonderobjekt ruin.bones); ohne Öl zeigt die Markierung auf Elinor
  'q_undead.rite': {
    pos: [120, -139],
    label: 'Gebeine im Ruinenhof (nachts)',
    variants: [{ when: [{ notItem: 'sacred_oil' }, { notFlag: 'undead.rite_done' }], npc: 'elinor', label: 'Schwester Elinor (geweihtes Öl)' }],
  },
  'q_undead.return': { npc: 'elinor', label: 'Schwester Elinor' },

  // ── Hauptgeschichte: Was aus den Sternen fällt ──
  'q_main.omen': { pos: [-31, -21], label: 'Chronik im Rathaus' },
  'q_main.descend': { location: 'loc.mine', label: 'Alter Silberstollen' },
  'q_main.prepare': {
    npc: 'elinor',
    label: 'Schwester Elinor',
    variants: [
      { when: [{ flag: 'amulet.kept' }, { notFlag: 'main.keeper_ready' }], npc: 'mirella', label: 'Mirella (Mondkraut-Tinktur)' },
      { when: [{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }], npc: 'thorwall', label: 'Thorwall am Feuer (19:30–21:30 Uhr): Wache am Sternenherz' },
    ],
  },
  'q_main.rest': { location: 'loc.mine', label: 'Sternenherz im Silberstollen' },
  'q_main.report': { npc: 'aldric', label: 'Dorfvorsteher Aldric' },
};

/**
 * Markierung einer Quest-Stufe unter Berücksichtigung der Varianten. `test` wertet Bedingungen aus
 * (im Spiel: `(cs) => evalAll(state, cs)`), damit diese Datei frei von Spiellogik bleibt.
 */
export function resolveQuestMarker(questId: string, stageId: string, test: (conds: Condition[]) => boolean): QuestMarker | undefined {
  const def = QUEST_MARKERS[`${questId}.${stageId}`];
  if (!def) return undefined;
  const v = def.variants?.find((x) => test(x.when));
  const pick = v ?? def;
  const out: QuestMarker = {};
  if (pick.npc !== undefined) out.npc = pick.npc;
  if (pick.location !== undefined) out.location = pick.location;
  if (pick.pos !== undefined) out.pos = pick.pos;
  if (pick.label !== undefined) out.label = pick.label;
  return out;
}
