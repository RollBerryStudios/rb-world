import type { Condition, Effect, SpecialDef, Vec2, WorldActionWay } from './types';

/**
 * Angeln am Silberlauf (Nebenbeschäftigung, 2.3) – ohne Zufall: Jeder Fisch hat seine Stelle und seine Stunde.
 * Wer mit der Angelrute zur richtigen Zeit an der richtigen Stelle auswirft, fängt ihn; jede Art beißt einmal am Tag
 * (Flag `daily.fish.<art>`, wird beim Tageswechsel gelöscht). Das erste Exemplar jeder Art merkt sich das Spiel
 * (`fish.caught.<art>`); wer alle sechs kennt, bekommt bei Jasper seinen Lohn (`jasper.fish_master`).
 *
 * Die Stellen sind Welt-Aktionen (wiederholbar, mit Wartezeit); je Stelle überschneiden sich die Stunden der Arten
 * nicht, damit immer höchstens ein Weg offen ist und nichts gewählt werden muss.
 */

export interface FishDef {
  id: string;
  /** Gegenstand (src/data/items.ts) */
  item: string;
  name: string;
  /** Mehrzahl, falls sie vom Namen abweicht (Rezepte mit mehreren Fischen) */
  plural?: string;
  /** Text beim Fang */
  text: string;
}

export const FISH: FishDef[] = [
  { id: 'trout', item: 'fish_trout', name: 'Bachforelle', text: 'Ein Ruck, ein silberner Bogen über dem Wasser – eine Bachforelle, gepunktet wie ein Sommerhimmel.' },
  { id: 'roach', item: 'fish_roach', name: 'Rotauge', plural: 'Rotaugen', text: 'Die Pose tanzt, du schlägst an: ein Rotauge. Kein Ruhm, aber ein Abendessen.' },
  { id: 'crayfish', item: 'fish_crayfish', name: 'Flusskrebs', text: 'Etwas zwickt in den Köder und lässt nicht los – ein Flusskrebs, empört bis in die Scherenspitzen.' },
  { id: 'silverscale', item: 'fish_silverscale', name: 'Silberschuppe', text: 'Im schwarzen Wasser glimmt etwas auf dich zu. Dann hängt sie am Haken: eine Silberschuppe, die schwach leuchtet wie Mondlicht.' },
  { id: 'pike', item: 'fish_pike', name: 'Hecht', text: 'Die Rute biegt sich bis zum Griff. Nach zähem Ringen liegt ein Hecht im Gras und sieht dich an, als wäre das alles deine Schuld.' },
  { id: 'eel', item: 'fish_eel', name: 'Aal', text: 'Lange nichts. Dann zieht etwas stetig und stur – ein Aal, glatt wie eine Ausrede.' },
];

export const FISH_MAP: Record<string, FishDef> = Object.fromEntries(FISH.map((f) => [f.id, f]));

export const fishCaughtFlag = (id: string): string => `fish.caught.${id}`;
export const fishDailyFlag = (id: string): string => `daily.fish.${id}`;
/** bei Jasper abgeholt (Flag gehört zu seinem Dialog) */
export const FISH_MASTER_FLAG = 'jasper.fish_master';
/** Bedingungen „alle Arten mindestens einmal gefangen“ */
export const ALL_FISH_CAUGHT: Condition[] = FISH.map((f) => ({ flag: fishCaughtFlag(f.id) }));

export interface FishingSpotDef {
  id: string;
  label: string;
  pos: Vec2;
  rot: number;
  /** Art, Stunden [von, bis) – über Mitternacht als [22, 4] – und Tageszeit fürs Etikett */
  bites: { fish: string; hour: [number, number]; when: string }[];
}

export const FISHING_SPOTS: FishingSpotDef[] = [
  {
    id: 'fish.pier', label: 'Angelplatz an Jaspers Steg', pos: [27.4, 80.2], rot: Math.PI / 2,
    bites: [{ fish: 'trout', hour: [5, 8], when: 'morgens' }, { fish: 'roach', hour: [8, 18], when: 'tagsüber' }, { fish: 'trout', hour: [18, 21], when: 'abends' }],
  },
  {
    id: 'fish.bridge', label: 'Angelplatz unter der Brücke', pos: [39.2, 12.2], rot: Math.PI / 2,
    bites: [{ fish: 'crayfish', hour: [8, 12], when: 'vormittags' }, { fish: 'silverscale', hour: [22, 4], when: 'nachts' }],
  },
  {
    id: 'fish.reeds', label: 'Angelplatz im Schilf', pos: [38.0, 31.5], rot: Math.PI / 2,
    bites: [{ fish: 'pike', hour: [11, 15], when: 'mittags' }, { fish: 'eel', hour: [21, 3], when: 'nachts' }],
  },
];

function biteWay(fishId: string, hour: [number, number], when: string): WorldActionWay {
  const f = FISH_MAP[fishId];
  const effects: Effect[] = [
    { type: 'giveItem', item: f.item },
    { type: 'setFlag', flag: fishDailyFlag(f.id) },
    { type: 'setFlag', flag: fishCaughtFlag(f.id) },
  ];
  return { requires: [{ hasItem: 'fishing_rod' }, { hour }, { notFlag: fishDailyFlag(f.id) }], label: `[${f.name}, ${when}]`, text: f.text, effects };
}

/** Angelstellen als Sonderobjekte des Außenbereichs */
export function fishingSpecials(area: string): SpecialDef[] {
  return FISHING_SPOTS.map((sp) => ({
    id: sp.id, kind: 'check' as const, model: 'fishing_spot', area, pos: sp.pos, rot: sp.rot, label: sp.label,
    action: {
      id: sp.id,
      prompt: 'Angel auswerfen',
      ways: sp.bites.map((b) => biteWay(b.fish, b.hour, b.when)),
      successText: 'Etwas hängt am Haken.',
      blockedText: 'Hier beißt gerade nichts. Ohne Angelrute geht es gar nicht, und jeder Fisch hat seine Stunde – und beißt nur einmal am Tag. Jasper weiß, wann wer wo steht.',
      effects: [{ type: 'sound', id: 'splash' }],
      repeatable: true,
      channel: { seconds: 4, text: 'Du wirfst die Leine aus und wartest …' },
      xp: 10,
    },
  }));
}

// ───────────────────────────── Kochen bei Rosa ─────────────────────────────

/**
 * Rosa kocht aus dem Fang (Gespräch im Goldenen Krug): Fisch und ein paar Münzen fürs Feuerholz gegen ein Gericht,
 * das deutlich besser stärkt als der rohe Fisch. Alle Rezepte stehen immer auf der Karte – fehlt die Zutat, ist die
 * Zeile gesperrt und nennt sie.
 */
export interface RecipeDef {
  id: string;
  /** Fischart (FISH) und Anzahl */
  fish: string;
  count: number;
  /** Gericht (src/data/items.ts) */
  item: string;
  name: string;
  fee: number;
}

export const RECIPES: RecipeDef[] = [
  { id: 'roach', fish: 'roach', count: 2, item: 'meal_roach', name: 'Bratfisch vom Blech', fee: 1 },
  { id: 'trout', fish: 'trout', count: 1, item: 'meal_trout', name: 'Forelle Müllerin', fee: 2 },
  { id: 'crayfish', fish: 'crayfish', count: 1, item: 'meal_crayfish', name: 'Krebssuppe', fee: 2 },
  { id: 'eel', fish: 'eel', count: 1, item: 'meal_eel', name: 'Aal in Salbei', fee: 2 },
  { id: 'pike', fish: 'pike', count: 1, item: 'meal_pike', name: 'Hechtklößchen', fee: 3 },
  { id: 'silverscale', fish: 'silverscale', count: 1, item: 'meal_silverscale', name: 'Silberschuppen-Sud', fee: 3 },
];
