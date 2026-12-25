import type { StatDef, StatId, TalentDef, TalentId } from '../types';

/**
 * Talente (Ja/Nein, keine Stufen) – docs/SPEC_WELT.md §2.5.
 * Talente einer Figur = Klasse ∪ Hintergrund ∪ Volk (∪ Bonustalent der Menschen).
 */
export const TALENTS: TalentDef[] = [
  { id: 'ueberreden', name: 'Überreden', description: 'Mit freundlichen Worten Türen öffnen: bessere Preise, offene Ohren, und mancher Streit endet ohne Groll.', icon: 'mug', color: '#d89a4a' },
  { id: 'taeuschen', name: 'Täuschen', description: 'Eine glaubhafte Geschichte zur rechten Zeit – Wachen, Goblins und Gauner glauben dir eher, als gut für sie ist.', icon: 'hood', color: '#8a6ab8' },
  { id: 'einschuechtern', name: 'Einschüchtern', description: 'Ein fester Blick, eine tiefe Stimme: Raufbolde weichen zurück, und selbst Goblinhäuptlinge hören zu.', icon: 'axe', color: '#b8463a' },
  { id: 'menschenkenntnis', name: 'Menschenkenntnis', description: 'Du merkst, wenn jemand flunkert oder Sorgen verbirgt – und erfährst so, was andere übersehen.', icon: 'gem', color: '#4a9ab8' },
  { id: 'auftreten', name: 'Auftreten', description: 'Lied, Geschichte oder Spottvers: Du ziehst Blicke auf dich, verdienst Münzen und bringst Wütende zum Lachen.', icon: 'lute', color: '#c86ab0' },
  { id: 'geschichte', name: 'Geschichte', description: 'Alte Wappen, vergessene Könige, verfallene Mauern – du liest in Steinen und Sagen, was einst geschah.', icon: 'scroll', color: '#a8844a' },
  { id: 'arkanes', name: 'Arkanes Wissen', description: 'Runen, Siegel und Zauberzeichen sind dir vertraut; magische Barrieren verraten dir ihr Geheimnis.', icon: 'book', color: '#5a7ad8' },
  { id: 'glaube', name: 'Glaube', description: 'Gebete, heilige Riten und die Ruhe der Toten – du weißt, was Geister und Gebeine besänftigt.', icon: 'holy_symbol', color: '#e0b84a' },
  { id: 'natur', name: 'Naturkunde', description: 'Kräuter, Wetter und Wald sind dir ein offenes Buch: Du findest Heilpflanzen und liest die Zeichen der Wildnis.', icon: 'herb', color: '#5a9a3a' },
  { id: 'heilkunde', name: 'Heilkunde', description: 'Verbände, Salben und ruhige Hände: Du versorgst Verletzte und erkennst Gift und Krankheit.', icon: 'potion', color: '#c84a4a' },
  { id: 'tiere', name: 'Tierkunde', description: 'Du verstehst, was ein Knurren, ein Scharren oder ein gesträubtes Fell bedeutet – und wie man Tiere beruhigt.', icon: 'pelt', color: '#8a6a3a' },
  { id: 'faehrten', name: 'Fährtenlesen', description: 'Abdrücke im Schlamm, geknickte Halme, Haare an der Rinde: Spuren erzählen dir, wer hier vorbeikam.', icon: 'boots', color: '#6a8a4a' },
  { id: 'spuersinn', name: 'Spürsinn', description: 'Dir entgeht nichts: versteckte Nischen, lose Steine, Stolperdrähte und Dinge, die nicht dorthin gehören.', icon: 'lantern', color: '#d8b060' },
  { id: 'schleichen', name: 'Schleichen', description: 'Leise Sohlen und ein Gespür für Schatten: Kreaturen bemerken dich viel später, wenn du schleichst.', icon: 'cloak', color: '#4a5a6a' },
  { id: 'schloesser', name: 'Schlösser knacken', description: 'Mit Dietrich und Geduld öffnest du Truhen, Gitter und Käfige – Diebeswerkzeug vorausgesetzt.', icon: 'lockpicks', color: '#8a8e96' },
  { id: 'fallen', name: 'Fallenkunde', description: 'Du erkennst Fallen, bevor sie zuschnappen, und entschärfst sie mit Diebeswerkzeug.', icon: 'rope', color: '#a87a3a' },
  { id: 'steinkunde', name: 'Steinkunde', description: 'Stollen, Gestein und Mauerwerk sprechen zu dir: lockere Keilsteine, verborgene Gänge, drohender Einsturz.', icon: 'ore', color: '#7a7a82' },
];

export const TALENT_MAP: Record<TalentId, TalentDef> = Object.fromEntries(TALENTS.map((t) => [t.id, t])) as Record<TalentId, TalentDef>;

export const TALENT_IDS: TalentId[] = TALENTS.map((t) => t.id);

export function isTalentId(v: unknown): v is TalentId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(TALENT_MAP, v);
}

/** Anzeigename eines Talents (unbekannt → ID) */
export function talentName(id: string): string {
  return (TALENT_MAP as Record<string, TalentDef | undefined>)[id]?.name ?? id;
}

/** Heldenwerte – docs/SPEC_WELT.md §2.1 */
export const STATS: StatDef[] = [
  { id: 'kraft', name: 'Kraft', short: 'KRA', description: 'Körperliche Hürden: Felsbrocken schieben, Tore aufbrechen, Armdrücken. Jeder Punkt gibt 2 Leben.', color: '#c8643a' },
  { id: 'geschick', name: 'Geschick', short: 'GES', description: 'Balancieren, Klettern, flinkes Schleichen. Ab 4 weichst du Fallen geschickt aus (halber Schaden).', color: '#4aa86a' },
  { id: 'magie', name: 'Magie', short: 'MAG', description: 'Magische Hürden wie Runen und Barrieren. Jeder Punkt über 2 verlängert Dauer und Reichweite deiner Fähigkeiten um 10 %.', color: '#6a7ad8' },
];

export const STAT_MAP: Record<StatId, StatDef> = Object.fromEntries(STATS.map((s) => [s.id, s])) as Record<StatId, StatDef>;

export function isStatId(v: unknown): v is StatId {
  return v === 'kraft' || v === 'geschick' || v === 'magie';
}

/** Leben (für Anzeigen neben den drei Werten) */
export const HP_LABEL = { name: 'Leben', description: 'Wie viel du aushältst, bevor dich die Kräfte verlassen. Wächst mit Kraft, Klasse und Stufe.' } as const;
