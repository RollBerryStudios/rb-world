import type { BackgroundDef } from '../types';

/**
 * Hintergründe – docs/SPEC_WELT.md §2.3. Beim Spielstart wird das Flag `bg.<id>` gesetzt; Händler (flagModifiers)
 * und Dialoge (Bedingung `{ background }` bzw. `{ flag: 'bg.<id>' }`) reagieren darauf.
 */
export const BACKGROUNDS: BackgroundDef[] = [
  {
    id: 'acolyte',
    name: 'Akolyth',
    nameF: 'Akolythin',
    description: 'Du hast Jahre im Dienst eines Tempels verbracht, Kerzen entzündet, Gebete gelernt und Pilger versorgt.',
    talents: ['glaube', 'menschenkenntnis'],
    feature: {
      name: 'Obdach der Gläubigen',
      description: 'Elinor heilt dich im Tempel kostenlos und spricht mit dir offener über die Dinge des Glaubens.',
    },
    items: [{ id: 'candle', qty: 2 }],
    gold: 10,
    color: '#e0c060',
    icon: 'candle',
  },
  {
    id: 'folk_hero',
    name: 'Volksheld',
    nameF: 'Volksheldin',
    description: 'Du stammst aus einfachen Verhältnissen und hast dich einmal mutig für deine Leute gegen Unrecht gestellt.',
    talents: ['tiere', 'natur'],
    feature: {
      name: 'Gastfreundschaft',
      description: 'Die Leute vom Land vertrauen dir: Auf Hof Grünwiese bekommst du einen Nachlass, und Ida, Tilda und Wendel reden offen mit dir.',
    },
    items: [{ id: 'bread', qty: 3 }],
    gold: 10,
    color: '#8aa84a',
    icon: 'sickle',
  },
  {
    id: 'criminal',
    name: 'Krimineller',
    nameF: 'Kriminelle',
    description: 'Du hast dein Brot früher am Rand des Gesetzes verdient – mit flinken Fingern und noch flinkeren Ausreden.',
    talents: ['schloesser', 'schleichen'],
    feature: {
      name: 'Kontakte in der Unterwelt',
      description: 'Du erkennst Gleichgesinnte: Vex und Jasper sprechen mit dir über Dinge, die sie anderen verschweigen.',
    },
    items: [{ id: 'thieves_tools', qty: 1 }],
    gold: 15,
    color: '#6a6a7a',
    icon: 'lockpicks',
  },
  {
    id: 'sage',
    name: 'Gelehrter',
    nameF: 'Gelehrte',
    description: 'Du hast Jahre über alten Schriften verbracht und weißt, wo man nach vergessenem Wissen sucht.',
    talents: ['arkanes', 'geschichte'],
    feature: {
      name: 'Forscherdrang',
      description: 'An der Alten Warte und im alten Silberstollen entdeckst du Hinweise, an denen andere achtlos vorübergehen.',
    },
    items: [{ id: 'candle', qty: 2 }],
    gold: 10,
    color: '#5a7ad8',
    icon: 'book',
  },
  {
    id: 'soldier',
    name: 'Soldat',
    nameF: 'Soldatin',
    description: 'Du hast in einer Grafschaftsschar gedient, Wache gestanden und gelernt, Befehle zu geben und zu befolgen.',
    talents: ['einschuechtern', 'heilkunde'],
    feature: {
      name: 'Kamerad in Waffen',
      description: 'Soldaten erkennen dich als einen der ihren: Rhogar vertraut dir, und Thorgrim gewährt dir Nachlass.',
    },
    items: [{ id: 'rations', qty: 2 }],
    gold: 10,
    color: '#a8463a',
    icon: 'shield_round',
  },
  {
    id: 'entertainer',
    name: 'Unterhalter',
    nameF: 'Unterhalterin',
    description: 'Ob Gaukler, Sänger oder Geschichtenerzähler – du lebst vom Applaus deines Publikums und vom Klimpern in deinem Hut.',
    talents: ['auftreten', 'taeuschen'],
    feature: {
      name: 'Gern gesehener Gast',
      description: 'Abends kannst du im Goldenen Krug auftreten und dir ein paar Münzen verdienen.',
    },
    items: [],
    gold: 15,
    color: '#c86ab0',
    icon: 'lute',
  },
];

export const BACKGROUND_MAP: Record<string, BackgroundDef> = Object.fromEntries(BACKGROUNDS.map((b) => [b.id, b]));

export const BACKGROUND_IDS: string[] = BACKGROUNDS.map((b) => b.id);

export function isBackgroundId(v: unknown): v is string {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(BACKGROUND_MAP, v);
}
