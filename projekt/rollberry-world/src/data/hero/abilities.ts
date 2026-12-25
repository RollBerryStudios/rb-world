import type { AbilityDef, AbilityEffectId, AbilityId, ItemAbilityDef, ItemAbilityId } from '../types';

/**
 * Fähigkeiten – docs/SPEC_WELT.md §3. Tasten 1–4 in der Reihenfolge der Freischaltung.
 * Grundwerte; Skalierung (Magie, Stufe 2/4) berechnet `abilityStats` in src/rules/hero.ts.
 * Laufzeit (Kreaturen, Effekte) setzt A anhand von `effect` um.
 */
export const ABILITIES: AbilityDef[] = [
  // ── Kämpfer ──
  {
    id: 'battle_cry', name: 'Kampfschrei', effect: 'battle_cry', unlock: { class: 'fighter', level: 1 },
    description: 'Ein donnernder Schrei: Tiere und Goblins in 10 m fliehen 12 Sekunden lang (nicht Untote, nicht Anführer). Vor einem Bau kann er ein ganzes Rudel vertreiben.',
    cooldown: 40, duration: 12, radius: 10, affects: ['beast', 'humanoid'], resolves: 'scare',
    fx: 'shockwave', icon: 'warhammer', color: '#d8643a',
  },
  {
    id: 'stalwart', name: 'Standhaft', effect: 'stalwart', unlock: { class: 'fighter', level: 3 },
    description: 'Du stemmst die Füße in den Boden: 15 Sekunden lang kosten Berührungen nur halb so viel Leben, und nichts stößt dich zurück.',
    cooldown: 60, duration: 15, power: 0.5,
    fx: 'golden_aura', icon: 'shield_heater', color: '#e0b84a',
  },
  {
    id: 'unstoppable', name: 'Unaufhaltsam', effect: 'unstoppable', unlock: { class: 'fighter', level: 5 },
    description: '15 Sekunden lang rennst du, ohne zu ermüden – und Kreaturen weichen dir aus dem Weg.',
    cooldown: 90, duration: 15,
    fx: 'dust_trail', icon: 'boots', color: '#b8885a',
  },
  // ── Magier ──
  {
    id: 'light', name: 'Licht', effect: 'light', unlock: { class: 'wizard', level: 1 },
    description: 'Eine warme Lichtkugel folgt dir 3 Minuten lang und erhellt 10 m. Spinnen und Untote meiden den Schein (6 m).',
    cooldown: 20, duration: 180, radius: 6, light: 10, affects: ['beast', 'undead'],
    fx: 'light_orb', icon: 'lantern', color: '#ffd870',
  },
  {
    id: 'sparks', name: 'Funkenflug', effect: 'sparks', unlock: { class: 'wizard', level: 3 },
    description: 'Ein Fächer knisternder Funken (8 m): Tiere und Goblins fliehen 15 Sekunden, Spinnennetze verbrennen.',
    cooldown: 35, duration: 15, range: 8, affects: ['beast', 'humanoid'], resolves: 'scare',
    fx: 'spark_cone', icon: 'candle', color: '#ff9a3a',
  },
  {
    id: 'misty_step', name: 'Nebelschritt', effect: 'misty_step', unlock: { class: 'wizard', level: 5 },
    description: 'Du zerfließt zu silbrigem Nebel und trittst bis zu 8 m weiter in Blickrichtung wieder hervor – auch über Spalten hinweg.',
    cooldown: 25, range: 8,
    fx: 'mist', icon: 'feather', color: '#a8c8e8',
  },
  // ── Schurke ──
  {
    id: 'shadow', name: 'Schatten', effect: 'shadow', unlock: { class: 'rogue', level: 1 },
    description: 'Du verschmilzt mit den Schatten: 25 Sekunden lang bemerken dich Kreaturen erst, wenn du fast vor ihnen stehst.',
    cooldown: 45, duration: 25, power: 0.2,
    fx: 'smoke_veil', icon: 'hood', color: '#6a6a8a',
  },
  {
    id: 'distraction', name: 'Ablenkung', effect: 'distraction', unlock: { class: 'rogue', level: 3 },
    description: 'Ein Steinwurf bis 15 m vor dich – klack! Kreaturen in der Nähe gehen 10 Sekunden lang nachsehen.',
    cooldown: 30, duration: 10, range: 15, radius: 15,
    fx: 'stone_throw', icon: 'pearl', color: '#a8a8a0',
  },
  {
    id: 'smoke_bomb', name: 'Rauchbombe', effect: 'smoke_bomb', unlock: { class: 'rogue', level: 5 },
    description: 'Eine Wolke beißenden Rauchs: Kreaturen in 8 m verlieren sofort deine Spur und trotten heim.',
    cooldown: 60, radius: 8,
    fx: 'smoke_cloud', icon: 'coal', color: '#8a8a90',
  },
  // ── Kleriker ──
  {
    id: 'healing_light', name: 'Heilendes Licht', effect: 'healing_light', unlock: { class: 'cleric', level: 1 },
    description: 'Goldener Glanz schließt deine Wunden: heilt 10 + 2 × Magie Leben.',
    cooldown: 30, heal: { base: 10, perMagie: 2 },
    fx: 'heal_glow', icon: 'potion', color: '#ffe08a',
  },
  {
    id: 'turn_undead', name: 'Untote bannen', effect: 'turn_undead', unlock: { class: 'cleric', level: 3 },
    description: 'Eine Welle heiligen Lichts: Untote in 12 m fliehen 20 Sekunden. Beim Ritus an den Gebeinen hält sie die Toten fern.',
    cooldown: 40, duration: 20, radius: 12, affects: ['undead'], resolves: 'ward',
    fx: 'light_wave', icon: 'holy_symbol', color: '#fff0b0',
  },
  {
    id: 'sanctuary', name: 'Schutzsegen', effect: 'sanctuary', unlock: { class: 'cleric', level: 5 },
    description: 'Eine schimmernde Kuppel umgibt dich 12 Sekunden lang: Keine Kreatur kann dich berühren.',
    cooldown: 90, duration: 12,
    fx: 'light_dome', icon: 'shield_round', color: '#f0e0a0',
  },
  // ── Waldläufer ──
  {
    id: 'track_sight', name: 'Fährtensicht', effect: 'track_sight', unlock: { class: 'ranger', level: 1 },
    description: '30 Sekunden lang leuchtet eine Spur zum Ziel deiner Aufgabe oder zum nächsten Bau – und verrät Verstecke am Weg.',
    cooldown: 20, duration: 30,
    fx: 'glow_trail', icon: 'bow', color: '#8ad870',
  },
  {
    id: 'soothe_beasts', name: 'Tiere besänftigen', effect: 'soothe_beasts', unlock: { class: 'ranger', level: 3 },
    description: 'Ruhige Worte in der Sprache des Waldes: Tiere in 12 m werden friedlich. Ein Rudel an seinem Bau lässt dich fortan in Ruhe.',
    cooldown: 40, duration: 30, radius: 12, affects: ['beast'], resolves: 'calm',
    fx: 'green_wave', icon: 'flower', color: '#6ac85a',
  },
  {
    id: 'camouflage', name: 'Tarnmantel', effect: 'camouflage', unlock: { class: 'ranger', level: 5 },
    description: 'Du wirst eins mit Laub und Schatten: 30 Sekunden unsichtbar, solange du nicht rennst.',
    cooldown: 60, duration: 30,
    fx: 'shimmer', icon: 'cloak', color: '#5a8a5a',
  },
  // ── Barde ──
  {
    id: 'calming_song', name: 'Beruhigende Melodie', effect: 'calming_song', unlock: { class: 'bard', level: 1 },
    description: 'Eine sanfte Weise: Tiere und Goblins in 10 m werden 20 Sekunden lang friedlich. Ein Rudel an seinem Bau lässt sich ganz beruhigen.',
    cooldown: 35, duration: 20, radius: 10, affects: ['beast', 'humanoid'], resolves: 'calm',
    fx: 'notes', icon: 'lute', color: '#d88ae0',
  },
  {
    id: 'inspiration', name: 'Inspiration', effect: 'inspiration', unlock: { class: 'bard', level: 3 },
    description: 'Ein beschwingter Vers: Deine Ausdauer füllt sich, und 20 Sekunden lang bist du um ein Fünftel schneller.',
    cooldown: 60, duration: 20, power: 0.2,
    fx: 'golden_sparks', icon: 'gem', color: '#ffd060',
  },
  {
    id: 'echo', name: 'Ablenkendes Echo', effect: 'echo', unlock: { class: 'bard', level: 5 },
    description: 'Du wirfst deine Stimme bis 15 m weit: Kreaturen folgen dem Klang 15 Sekunden lang.',
    cooldown: 30, duration: 15, range: 15, radius: 15,
    fx: 'sound_waves', icon: 'scroll', color: '#b08ae0',
  },
  // ── Volk ──
  {
    id: 'dragon_breath', name: 'Drachenodem', effect: 'sparks', unlock: { race: 'dragonborn', level: 1 },
    description: 'Ein Atemstoß aus Funken und Glut (8 m): Tiere und Goblins fliehen 15 Sekunden, Spinnennetze verbrennen.',
    cooldown: 35, duration: 15, range: 8, affects: ['beast', 'humanoid'], resolves: 'scare',
    fx: 'spark_cone', icon: 'scale_armor', color: '#ff7a3a',
  },
];

export const ABILITY_MAP: Record<AbilityId, AbilityDef> = Object.fromEntries(ABILITIES.map((a) => [a.id, a])) as Record<AbilityId, AbilityDef>;

export const ABILITY_IDS: AbilityId[] = ABILITIES.map((a) => a.id);

export function isAbilityId(v: unknown): v is AbilityId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ABILITY_MAP, v);
}

/**
 * Gegenstände als Alternative für alle (SPEC_WELT §3). Werte sind fest (keine Skalierung).
 * Die Fackel ist Ausrüstung (Nebenhand, stats.light) und braucht keinen Eintrag.
 */
export const ITEM_ABILITIES: ItemAbilityDef[] = [
  {
    id: 'holy_water', item: 'holy_water', name: 'Weihwasser', effect: 'turn_undead',
    description: 'Geweihte Tropfen: Untote in 8 m fliehen 25 Sekunden. Beim Ritus hält es die Toten fern.',
    duration: 25, radius: 8, affects: ['undead'], resolves: 'ward', fx: 'holy_splash', icon: 'vial', color: '#c8e0ff',
  },
  {
    id: 'spark_powder', item: 'spark_powder', name: 'Funkenpulver', effect: 'sparks',
    description: 'Eine Prise vor dich geworfen (6 m): Tiere und Goblins fliehen 15 Sekunden, Spinnennetze verbrennen.',
    duration: 15, range: 6, affects: ['beast', 'humanoid'], resolves: 'scare', fx: 'spark_cone', icon: 'candle', color: '#ff9a3a',
  },
  {
    id: 'bait_meat', item: 'bait_meat', name: 'Fleischköder', effect: 'bait',
    description: 'Vor dich geworfen: Tiere in 15 m fressen 40 Sekunden lang und lassen dich in Ruhe. Am Wolfsbau beruhigt das das Rudel.',
    duration: 40, range: 4, radius: 15, affects: ['beast'], resolves: 'calm', fx: 'bait', icon: 'ration', color: '#a8443a',
  },
  {
    id: 'smoke_ball', item: 'smoke_ball', name: 'Rauchkugel', effect: 'smoke_bomb',
    description: 'Zerplatzt in dichtem Rauch: Kreaturen in 8 m verlieren deine Spur und kehren heim.',
    radius: 8, fx: 'smoke_cloud', icon: 'coal', color: '#8a8a90',
  },
];

export const ITEM_ABILITY_MAP: Record<ItemAbilityId, ItemAbilityDef> = Object.fromEntries(ITEM_ABILITIES.map((a) => [a.id, a])) as Record<ItemAbilityId, ItemAbilityDef>;

export function isItemAbilityId(v: unknown): v is ItemAbilityId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ITEM_ABILITY_MAP, v);
}

/** Alle Wirkungen, die Spinnennetze verbrennen (Funkenflug, Drachenodem, Funkenpulver) */
export const FIRE_EFFECTS: AbilityEffectId[] = ['sparks'];
