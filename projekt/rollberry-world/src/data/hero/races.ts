import type { RaceHeroDef, RaceId } from '../types';

/**
 * Heldenseite der Völker – docs/SPEC_WELT.md §2.4 (ergänzt src/data/races.ts: Aussehen, Körper, Namen).
 * Bonus +1 auf einen Wert, Volkstalente und eine passive Besonderheit (ID für Laufzeit und Inhalte).
 */
export const RACE_HERO: Record<RaceId, RaceHeroDef> = {
  human: {
    race: 'human',
    statBonus: { kraft: 1 },
    talents: [],
    bonusTalent: true,
    passive: {
      id: 'worldly',
      name: 'Weltgewandt',
      description: 'Du kennst die Gepflogenheiten auf jedem Markt: 5 % Rabatt bei allen Händlern. Dazu ein Talent deiner Wahl.',
    },
  },
  high_elf: {
    race: 'high_elf',
    statBonus: { magie: 1 },
    talents: ['arkanes'],
    passive: {
      id: 'keen_elf',
      name: 'Elfensinne',
      description: 'Deine feinen Ohren hören jedes Knacken im Unterholz: Kreaturen bemerken dich 15 % später.',
    },
  },
  wood_elf: {
    race: 'wood_elf',
    statBonus: { geschick: 1 },
    talents: ['natur', 'spuersinn'],
    passive: {
      id: 'woodwalker',
      name: 'Waldgänger',
      description: 'Zwischen Bäumen bist du zu Hause: Im Wald schleichend bist du fast unsichtbar.',
    },
  },
  dwarf: {
    race: 'dwarf',
    statBonus: { kraft: 1 },
    talents: ['steinkunde'],
    hpBonus: 4,
    passive: {
      id: 'dwarven_tough',
      name: 'Zäh',
      description: 'Aus Fels gehauen: +4 Leben, und Spinnengift kann dir nur halb so viel anhaben.',
    },
  },
  halfling: {
    race: 'halfling',
    statBonus: { geschick: 1 },
    talents: ['schleichen'],
    passive: {
      id: 'lucky',
      name: 'Glückspilz',
      description: 'Das Glück ist mit den Kleinen: Fallen treffen dich nur halb so hart, und manchmal findest du ein paar Münzen mehr.',
    },
  },
  gnome: {
    race: 'gnome',
    statBonus: { magie: 1 },
    talents: ['fallen'],
    passive: {
      id: 'tinker',
      name: 'Tüftler',
      description: 'Zahnräder, Federn und Riegel verstehst du auf einen Blick: Du erkennst Mechanismen und Fallen und öffnest knifflige Schlösser mit Diebeswerkzeug.',
    },
  },
  half_elf: {
    race: 'half_elf',
    statBonus: { geschick: 1 },
    talents: ['ueberreden'],
    passive: {
      id: 'two_worlds',
      name: 'Zwei Welten',
      description: 'Zuhause bei Elfen wie bei Menschen: Beide vertrauen dir schneller und erzählen dir mehr.',
    },
  },
  orc: {
    race: 'orc',
    statBonus: { kraft: 1 },
    talents: ['einschuechtern'],
    passive: {
      id: 'fearsome',
      name: 'Furchteinflößend',
      description: 'Wenn du brüllst, zittert der Wald: Tiere fliehen bei Kampfschrei und Einschüchterung länger, und Goblins zollen dir Respekt.',
    },
  },
  tiefling: {
    race: 'tiefling',
    statBonus: { magie: 1 },
    talents: ['taeuschen'],
    passive: {
      id: 'fire_touched',
      name: 'Feuerfest',
      description: 'Höllenglut im Blut: Feuer schadet dir nicht, und mit einer Berührung deiner Fingerspitzen gehen Spinnennetze in Flammen auf.',
    },
  },
  dragonborn: {
    race: 'dragonborn',
    statBonus: { kraft: 1 },
    talents: ['einschuechtern'],
    ability: 'dragon_breath',
    passive: {
      id: 'dragon_breath',
      name: 'Drachenodem',
      description: 'Ein Atemstoß aus Funken und Glut: Tiere und Goblins fliehen, Spinnennetze verbrennen (Fähigkeit ab Stufe 1).',
    },
  },
};

export function raceHeroOf(race: string): RaceHeroDef {
  return (RACE_HERO as Record<string, RaceHeroDef | undefined>)[race] ?? RACE_HERO.human;
}
