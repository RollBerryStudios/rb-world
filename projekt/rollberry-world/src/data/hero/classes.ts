import type { ClassDef, ClassId } from '../types';

/**
 * Klassen – docs/SPEC_WELT.md §2.2. Werte Kraft/Geschick/Magie, Leben-Bonus, Talente, Fähigkeiten (Stufe 1, 3, 5)
 * und Startausrüstung (ersetzt die Kleidung des Outfits in diesen Slots).
 */
export const CLASSES: ClassDef[] = [
  {
    id: 'fighter',
    name: 'Kämpfer',
    nameF: 'Kämpferin',
    description:
      'Gestählt in Wind und Wetter, mit Kettenhemd und Schild. Kämpfer halten viel aus, stellen sich jeder Gefahr in den Weg und vertreiben Raubtiere mit einem einzigen Schrei.',
    playstyle: 'Mitten hinein: viel Leben, guter Schutz, und wer dir zu nahe kommt, ergreift die Flucht.',
    stats: { kraft: 3, geschick: 2, magie: 1 },
    hpBonus: 8,
    talents: ['einschuechtern', 'geschichte'],
    abilities: ['battle_cry', 'stalwart', 'unstoppable'],
    kit: {
      equipment: { body: 'chain_mail_heavy', mainHand: 'sword_long', offHand: 'shield_round' },
      items: [{ id: 'torch', qty: 1 }],
    },
    color: '#b8463a',
    icon: 'longsword',
  },
  {
    id: 'wizard',
    name: 'Magier',
    nameF: 'Magierin',
    description:
      'Gelehrte der arkanen Künste mit Zauberbuch und Eichenstab. Magier erhellen finstere Stollen, lesen alte Runen und schreiten wie Nebel über Abgründe.',
    playstyle: 'Mit Köpfchen und Zauberei: Licht im Dunkeln, Funken gegen Netze und Raubtiere, Wege, die andere nicht sehen.',
    stats: { kraft: 1, geschick: 2, magie: 3 },
    hpBonus: 2,
    talents: ['arkanes', 'geschichte'],
    abilities: ['light', 'sparks', 'misty_step'],
    kit: {
      equipment: { body: 'robe_scholar', mainHand: 'staff_oak', offHand: 'spellbook' },
      items: [{ id: 'candle', qty: 2 }],
    },
    color: '#4a6ac8',
    icon: 'staff',
  },
  {
    id: 'rogue',
    name: 'Schurke',
    nameF: 'Schurkin',
    description:
      'Leise Sohlen, flinke Finger und ein Beutel voller Dietriche. Schurken schleichen an Wachen vorbei, öffnen jedes Schloss und wissen, wie man im Rauch verschwindet.',
    playstyle: 'Ungesehen ans Ziel: schleichen, ablenken, Schlösser knacken und Fallen entschärfen.',
    stats: { kraft: 1, geschick: 4, magie: 1 },
    hpBonus: 4,
    talents: ['schloesser', 'fallen', 'schleichen', 'taeuschen'],
    abilities: ['shadow', 'distraction', 'smoke_bomb'],
    kit: {
      equipment: { body: 'leather_armor', mainHand: 'rapier' },
      items: [{ id: 'thieves_tools', qty: 1 }],
    },
    color: '#5a5a6a',
    icon: 'dagger',
  },
  {
    id: 'cleric',
    name: 'Kleriker',
    nameF: 'Klerikerin',
    description:
      'Diener des Morgenlichts mit Schild, Kolben und heiligem Symbol. Kleriker heilen Wunden, bannen ruhelose Tote und hüllen sich in schützendes Licht.',
    playstyle: 'Licht gegen Finsternis: heilen, Untote bannen und Gefahren mit einem Segen abwehren.',
    stats: { kraft: 2, geschick: 1, magie: 3 },
    hpBonus: 6,
    talents: ['glaube', 'heilkunde', 'menschenkenntnis'],
    abilities: ['healing_light', 'turn_undead', 'sanctuary'],
    kit: {
      equipment: { body: 'scale_mail', mainHand: 'mace', offHand: 'shield_heater', amulet: 'holy_symbol' },
      items: [{ id: 'holy_water', qty: 1 }],
    },
    color: '#d8b04a',
    icon: 'holy_symbol',
  },
  {
    id: 'ranger',
    name: 'Waldläufer',
    nameF: 'Waldläuferin',
    description:
      'Zuhause zwischen Farn und Fichten, mit Langbogen und wachem Blick. Waldläufer lesen jede Fährte, sprechen die Sprache der Tiere und verschmelzen mit dem Wald.',
    playstyle: 'Der Wildnis verbunden: Spuren folgen, Tiere besänftigen, unsichtbar durchs Unterholz.',
    stats: { kraft: 2, geschick: 3, magie: 1 },
    hpBonus: 6,
    talents: ['faehrten', 'tiere', 'natur', 'schleichen'],
    abilities: ['track_sight', 'soothe_beasts', 'camouflage'],
    kit: {
      equipment: { body: 'leather_armor', mainHand: 'bow_long' },
      items: [{ id: 'rations', qty: 2 }],
    },
    color: '#4a8a3a',
    icon: 'bow',
  },
  {
    id: 'bard',
    name: 'Barde',
    nameF: 'Bardin',
    description:
      'Sänger, Spötter und Geschichtenerzähler mit Laute und Rapier. Barden besänftigen Tier und Goblin mit einer Melodie, beflügeln sich selbst und reden sich aus jeder Klemme.',
    playstyle: 'Mit Worten und Musik: überreden, verzaubern, ablenken – und immer ein Lied auf den Lippen.',
    stats: { kraft: 1, geschick: 3, magie: 2 },
    hpBonus: 4,
    talents: ['ueberreden', 'auftreten', 'taeuschen', 'menschenkenntnis'],
    abilities: ['calming_song', 'inspiration', 'echo'],
    kit: {
      equipment: { body: 'leather_armor', mainHand: 'rapier', offHand: 'lute' },
      items: [{ id: 'mead', qty: 1 }],
    },
    color: '#a04ab8',
    icon: 'lute',
  },
];

export const CLASS_MAP: Record<ClassId, ClassDef> = Object.fromEntries(CLASSES.map((c) => [c.id, c])) as Record<ClassId, ClassDef>;

export const CLASS_IDS: ClassId[] = CLASSES.map((c) => c.id);

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CLASS_MAP, v);
}
