import type { CreatureDef, CreatureKind, CreatureReaction } from '../types';

/**
 * Kreaturen – docs/SPEC_WELT.md §4.1. Monster sind Atmosphäre und Gefahr, keine Gegner: Sie bemerken dich,
 * verfolgen dich, und Berührung kostet Leben. Nichts wird getötet.
 *
 * `reactsTo` wie in der Tabelle „Verscheuchbar durch“:
 *  scare = Kampfschrei/Funken/Drachenodem lassen sie fliehen · calm = Melodie/Besänftigen machen sie friedlich ·
 *  bait = Fleischköder · light = meiden Licht (Licht-Kugel, Fackel) · fire = fliehen vor Feuer (Funken, Fackel) ·
 *  smoke = fliehen vor Rauch · ward = Bannen/Weihwasser · parley = nur Unterhandlung.
 * Rauchbombe/Rauchkugel lassen JEDE Kreatur die Spur verlieren (SPEC §3); Schleichen/Schatten wirken auf alle.
 * Laufzeit (Verhalten, Faktoren): src/engine/creatures (A); Schaden mit Schutz: creatureDamage in src/rules/groups.ts.
 */
export const CREATURES: CreatureDef[] = [
  {
    id: 'wolf', name: 'Wolf', model: 'wolf', kind: 'beast',
    noticeRadius: 15, walkSpeed: 1.6, chaseSpeed: 6.0, touchDamage: 4,
    reactsTo: ['scare', 'calm', 'bait'], traits: ['howls', 'circles'],
    description: 'Graue Schatten zwischen den Stämmen. Sie heulen in der Dämmerung und umkreisen, was ihnen fremd ist.',
  },
  {
    id: 'dire_wolf', name: 'Graufell', epithet: 'Schreckenswolf', model: 'dire_wolf', kind: 'beast',
    noticeRadius: 18, walkSpeed: 1.6, chaseSpeed: 6.2, touchDamage: 6,
    reactsTo: ['scare', 'calm', 'bait'], scareDuration: 6, traits: ['pack_leader', 'howls'],
    description: 'Der Leitwolf des Rudels, groß wie ein Kalb, mit silbergrauem Nackenfell. Er lässt sich nicht lange verscheuchen.',
  },
  {
    id: 'worg', name: 'Worg', model: 'worg', kind: 'beast',
    noticeRadius: 16, walkSpeed: 1.5, chaseSpeed: 6.0, touchDamage: 6,
    reactsTo: ['scare', 'calm', 'bait'], traits: ['companion'],
    description: 'Ein struppiges, verschlagenes Biest mit gelben Augen – Krummzahns Begleiter, der jedem Befehl seines Herrn folgt.',
  },
  {
    id: 'rat', name: 'Riesenratte', model: 'rat', kind: 'beast',
    noticeRadius: 6, walkSpeed: 1.0, chaseSpeed: 4.0, touchDamage: 1,
    reactsTo: ['scare', 'calm', 'bait', 'light'], traits: ['flees_fast'],
    description: 'Fett, frech und so groß wie eine Katze. Ein lautes Wort oder ein Lichtschein, und sie huscht davon.',
  },
  {
    id: 'spider_small', name: 'Wolfsspinne', model: 'spider_small', kind: 'beast',
    noticeRadius: 8, walkSpeed: 1.2, chaseSpeed: 5.0, touchDamage: 3, touchEffect: { slow: 3, poison: true },
    reactsTo: ['scare', 'light', 'fire'], traits: ['lurks_walls'],
    description: 'Haarige Beine, viele Augen: Sie lauert an Wänden und Decken und scheut das Licht. Ihr Biss macht die Glieder schwer.',
  },
  {
    id: 'spider', name: 'Riesenspinne', model: 'spider', kind: 'beast',
    noticeRadius: 10, walkSpeed: 1.0, chaseSpeed: 4.5, touchDamage: 5, touchEffect: { slow: 3, poison: true },
    reactsTo: ['fire', 'light'], traits: ['spins_webs', 'lurks_walls'],
    description: 'Die Herrin der Seitenhöhle. Ihre klebrigen Netze versperren den Weg – nur Feuer löst sie.',
  },
  {
    id: 'goblin', name: 'Goblin', model: 'goblin', kind: 'humanoid',
    noticeRadius: 14, walkSpeed: 1.3, chaseSpeed: 5.2, touchDamage: 3,
    reactsTo: ['scare', 'calm', 'smoke'], traits: ['shouts'], alertText: 'Eindringling!',
    description: 'Klein, grün und gierig. Goblins zanken am Feuer um Beute, schreien bei jedem Fremden Alarm – und laufen bei Lärm und Rauch davon.',
  },
  {
    id: 'goblin_archer', name: 'Goblin-Späher', model: 'goblin_archer', kind: 'humanoid',
    noticeRadius: 18, walkSpeed: 1.3, chaseSpeed: 5.0, touchDamage: 2,
    reactsTo: ['scare', 'calm', 'smoke'], traits: ['alarm_call'], alertText: 'Alarm! Alarm!',
    description: 'Mit scharfen Augen hält der Späher Wache und warnt die anderen mit gellendem Ruf.',
  },
  {
    id: 'goblin_boss', name: 'Krummzahn', epithet: 'Goblinhäuptling', model: 'goblin_boss', kind: 'humanoid',
    noticeRadius: 14, walkSpeed: 1.2, chaseSpeed: 4.8, touchDamage: 5,
    reactsTo: ['parley'], boss: true, traits: ['throne'], alertText: 'Wer stört Krummzahn?',
    description: 'Der selbsternannte König des Silberlochs thront auf geraubten Kisten. Mit ihm muss man reden – oder ihm aus dem Weg gehen.',
  },
  {
    id: 'skeleton', name: 'Skelett', model: 'skeleton', kind: 'undead',
    noticeRadius: 12, walkSpeed: 1.0, chaseSpeed: 4.2, touchDamage: 5,
    reactsTo: ['ward', 'light'], traits: ['creaks', 'shambles'],
    description: 'Knarzende Gebeine in rostigem Kettenhemd, die keine Ruhe finden. Heiliges Licht treibt sie zurück.',
  },
  {
    id: 'skeleton_archer', name: 'Skelettwächter', model: 'skeleton_archer', kind: 'undead',
    noticeRadius: 14, walkSpeed: 1.0, chaseSpeed: 4.0, touchDamage: 4,
    reactsTo: ['ward', 'light'], traits: ['creaks', 'patrols'],
    description: 'Ein stummer Wachposten der alten Garnison, der noch immer seine Runden über die Mauern dreht.',
  },
  {
    id: 'skeleton_captain', name: 'Hauptmann Varn', epithet: 'Untoter Hauptmann', model: 'skeleton_captain', kind: 'undead',
    noticeRadius: 14, walkSpeed: 1.0, chaseSpeed: 4.6, touchDamage: 7,
    reactsTo: ['ward'], wardDuration: 8, boss: true, traits: ['rests_at_rite'],
    description: 'Der letzte Hauptmann der Alten Warte. Bannen hält ihn nur kurz auf – erst der Ritus an den Gebeinen schenkt ihm Ruhe.',
  },
];

export const CREATURE_MAP: Record<string, CreatureDef> = Object.fromEntries(CREATURES.map((c) => [c.id, c]));

export function getCreature(id: string): CreatureDef | undefined {
  return CREATURE_MAP[id];
}

/** Reagiert die Kreatur auf diese Wirkung? */
export function creatureReacts(id: string, reaction: CreatureReaction): boolean {
  return CREATURE_MAP[id]?.reactsTo.includes(reaction) ?? false;
}

export const CREATURE_KIND_LABELS: Record<CreatureKind, { one: string; many: string }> = {
  beast: { one: 'Tier', many: 'Tiere' },
  humanoid: { one: 'Goblin', many: 'Goblins' },
  undead: { one: 'Untoter', many: 'Untote' },
};
