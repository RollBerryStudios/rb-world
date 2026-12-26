/**
 * Zentrale, darstellungsunabhängige Datentypen.
 * Alle Spielinhalte (Rassen, Gegenstände, NPCs, Dialoge, Quests, Gebäude, Regionen)
 * werden über diese Strukturen mit stabilen string-Kennungen beschrieben.
 */

// ───────────────────────────── Rassen & Aussehen ─────────────────────────────

export type RaceId =
  | 'human'
  | 'high_elf'
  | 'wood_elf'
  | 'dwarf'
  | 'halfling'
  | 'gnome'
  | 'half_elf'
  | 'orc'
  | 'tiefling'
  | 'dragonborn';

export type BodyType = 'm' | 'f';

export type EarShape = 'round' | 'pointed' | 'long' | 'large' | 'small_pointed' | 'none';

export interface RaceBodyDef {
  /** Grundgröße in Metern (Scheitel) für Körpertyp m; f ist ~4 % kleiner. */
  height: number;
  /** Anteil der Beinlänge (Hüfte bis Sohle) an der Gesamtgröße. Mensch ≈ 0.47 */
  legRatio: number;
  /** Kopfgröße relativ zu einem Menschen gleicher Größe (1 = normal). */
  headScale: number;
  /** Schulter-/Rumpfbreite relativ zum Menschen. */
  width: number;
  /** Gliedmaßendicke relativ zum Menschen. */
  limbThickness: number;
}

export type RaceOptionDef =
  | { id: string; label: string; type: 'slider'; min: number; max: number; step: number; default: number }
  | { id: string; label: string; type: 'choice'; choices: { id: string; label: string }[]; default: string }
  | { id: string; label: string; type: 'color'; colors: string[]; default: string };

export interface FacePresetDef {
  id: string;
  label: string;
  /** Alle Werte ~0..1 (0.5 = neutral). */
  eyeSize: number;
  eyeSpacing: number;
  noseSize: number;
  noseLength: number;
  jaw: number;
  brow: number;
  cheek: number;
  mouthWidth: number;
}

export interface BodyPresetDef {
  id: string;
  label: string;
  /** Multiplikatoren ~0.8..1.3 */
  shoulders: number;
  chest: number;
  belly: number;
  hips: number;
  limbs: number;
}

export interface RaceDef {
  id: RaceId;
  name: string;
  plural: string;
  description: string;
  traits: string[];
  bonus: {
    slots?: number;
    maxHp?: number;
    maxStamina?: number;
    /** Multiplikator auf Gehgeschwindigkeit, z. B. 1.05 */
    speed?: number;
    staminaRegen?: number;
  };
  body: RaceBodyDef;
  /** Erlaubter Bereich des Größenreglers als Multiplikator. */
  heightRange: [number, number];
  skin: { label: string; colors: string[]; scaled?: boolean };
  hair: { styles: string[]; colors: string[] };
  beard: { styles: string[] };
  eyeColors: string[];
  ears: EarShape;
  features: {
    tusks?: boolean;
    horns?: boolean;
    tail?: boolean;
    snout?: boolean;
    bigNose?: boolean;
    bigFeet?: boolean;
  };
  options: RaceOptionDef[];
  facePresets: FacePresetDef[];
  names: { m: string[]; f: string[] };
}

export interface Appearance {
  race: RaceId;
  bodyType: BodyType;
  bodyPreset: string;
  facePreset: string;
  /** 0..1 innerhalb von heightRange der Rasse */
  height: number;
  skin: string;
  hairStyle: string;
  hairColor: string;
  beardStyle: string;
  eyeColor: string;
  raceOptions: Record<string, number | string>;
}

// ───────────────────────────── Gegenstände ─────────────────────────────

export type ItemCategory = 'equipment' | 'consumable' | 'material' | 'quest';

export type EquipSlot = 'head' | 'body' | 'legs' | 'feet' | 'cloak' | 'mainHand' | 'offHand' | 'amulet';

export const EQUIP_SLOTS: EquipSlot[] = ['head', 'body', 'legs', 'feet', 'cloak', 'mainHand', 'offHand', 'amulet'];

export type EquipmentMap = Partial<Record<EquipSlot, string>>;

/** Eigene Bilder einzelner Gegenstände (gezeichnet in ui/iconGoods.ts) */
export type GoodShape =
  | 'hoe' | 'fishing_rod' | 'ladle' | 'torch' | 'battleaxe' | 'longbow' | 'rune_staff' | 'shirt' | 'doublet' | 'coat'
  | 'dress' | 'vestment' | 'studded' | 'iron_boots' | 'kerchief' | 'amulet_fangs' | 'amulet_leaf' | 'amulet_fox'
  | 'amulet_company' | 'amulet_star' | 'pendant_oak' | 'amulet_ward' | 'amulet_dawn' | 'potion_grand' | 'potion_cone'
  | 'potion_drop' | 'holy_water' | 'oil_flask' | 'pouch' | 'smoke_ball' | 'bone_dust' | 'pretzel' | 'sausage'
  | 'rock_salt' | 'meat' | 'fish_dish' | 'trout_dish' | 'eel_dish' | 'crayfish_soup' | 'dumplings' | 'silver_broth'
  | 'teacup' | 'pike' | 'eel' | 'crayfish' | 'smoked_fish' | 'moonwort' | 'sage' | 'bracket' | 'fleece' | 'fur_tuft'
  | 'amber' | 'bead' | 'wedges' | 'rune_wedge' | 'casket' | 'ember_pot' | 'sack' | 'stamp' | 'chalk' | 'dawn_candle'
  | 'cage_key' | 'wheel_ring' | 'contract' | 'old_letter' | 'rubbing_stone' | 'rubbing_tablet' | 'orders' | 'sketch'
  | 'spellbook'
  | 'hide' | 'silver_ore' | 'ingots' | 'trout' | 'knotted_rope';

export type IconShape =
  | GoodShape
  | 'sword' | 'longsword' | 'dagger' | 'axe' | 'hammer' | 'staff' | 'sickle'
  | 'shield_round' | 'shield_heater' | 'lantern'
  | 'helmet' | 'hood' | 'hat' | 'circlet' | 'cap'
  | 'tunic' | 'robe' | 'jerkin' | 'armor' | 'chainmail' | 'apron'
  | 'trousers' | 'boots' | 'shoes' | 'cloak' | 'amulet'
  | 'potion' | 'herb' | 'flower' | 'mushroom' | 'bread' | 'cheese' | 'apple' | 'stew' | 'mug' | 'bottle' | 'fish' | 'cake'
  | 'ingot' | 'coal' | 'leather' | 'wool' | 'feather' | 'pearl' | 'coin' | 'key' | 'letter' | 'scroll' | 'book' | 'gem'
  | 'barrel' | 'fitting' | 'candle' | 'rope' | 'bell'
  | 'bow' | 'crossbow' | 'mace' | 'spear' | 'rapier' | 'greatsword' | 'lute' | 'lockpicks' | 'pelt' | 'web' | 'ore'
  | 'bones' | 'holy_symbol' | 'vial' | 'ration' | 'scale_armor' | 'warhammer' | 'scimitar';

export interface IconSpec {
  shape: IconShape;
  color: string;
  accent?: string;
}

/**
 * Visuelle Beschreibung eines ausrüstbaren Gegenstands am Charaktermodell.
 * kind-Werte je Slot:
 *  body:     'shirt' | 'tunic' | 'robe' | 'jerkin' | 'apron' | 'doublet' | 'gambeson' | 'leather_armor' | 'chainmail' | 'dress' | 'vestment'
 *  legs:     'trousers' | 'leggings'
 *  feet:     'boots' | 'shoes' | 'iron_boots' | 'sandals'
 *  head:     'hood' | 'hat_feather' | 'helm' | 'circlet' | 'cap' | 'kerchief'
 *  cloak:    'cloak'
 *  mainHand: 'sword' | 'longsword' | 'dagger' | 'axe' | 'hammer' | 'staff' | 'sickle' | 'hoe' | 'fishing_rod' | 'ladle'
 *  offHand:  'shield_round' | 'shield_heater' | 'lantern' | 'book'
 *  amulet:   'amulet'
 */
export interface VisualSpec {
  kind: string;
  /** Hauptfarbe */
  color: string;
  /** Zweitfarbe (Besatz, Futter, Griff …) */
  color2?: string;
  /** Drittfarbe (Gürtel, Metall, Edelstein …) */
  color3?: string;
  /** Länge 0..1 (z. B. Robe/Umhang); optional */
  length?: number;
}

export interface ItemStats {
  /** Schutz (verringert Schaden durch Kreaturen um 8 % je Punkt): leichte Rüstung 1, mittlere 2, schwere 3, Schild 1, Helm 1, magisch +1 */
  armor?: number;
  maxHp?: number;
  maxStamina?: number;
  /** Multiplikator-Bonus, z. B. 0.05 = +5 % */
  speed?: number;
  staminaRegen?: number;
  /** Lichtquelle (Laterne, Fackel) – Reichweite in Metern */
  light?: number;
  /** Leiser beim Schleichen: Bemerk-Radius der Kreaturen × (1 − stealth), z. B. 0.2 (Elfenstiefel) */
  stealth?: number;
}

export interface ItemUse {
  /** Feste Heilung in Leben */
  hp?: number;
  stamina?: number;
  /** Hebt den Fluch auf */
  cure?: boolean;
  message?: string;
  /**
   * Wirkung in der Welt (Weihwasser, Funkenpulver, Fleischköder, Rauchkugel): Das Inventar verbraucht den Gegenstand
   * und meldet die Wirkung an das Spiel (src/systems/inventory.ts → useItem … ability).
   */
  ability?: AbilityId | ItemAbilityId;
}

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  category: ItemCategory;
  /** Grundwert in Gold (Handelspreise leiten sich davon ab). */
  value: number;
  stackable: boolean;
  maxStack?: number;
  icon: IconSpec;
  slot?: EquipSlot;
  stats?: ItemStats;
  /** Haupthand: braucht beide Hände (Nebenhand bleibt frei) */
  twoHanded?: boolean;
  /** Magischer Gegenstand (Anzeige „magisch“, Seltenheit) */
  magic?: { rarity: 'uncommon' | 'rare' };
  /** Werkzeug (z. B. Diebeswerkzeug) – Besitz im Rucksack genügt */
  tool?: ToolId;
  visual?: VisualSpec;
  use?: ItemUse;
  /** Nicht verkäuflich (Quest-Gegenstände sind es nie). */
  noSell?: boolean;
  /** Form des Modells, wenn der Gegenstand in der Welt liegt. */
  worldModel?: 'herb' | 'moonwort' | 'mushroom' | 'flower' | 'bottle' | 'pouch' | 'book' | 'letter' | 'ingot' | 'weapon' | 'amulet' | 'coin' | 'crate' | 'pearl' | 'generic';
}

export interface ItemStack {
  id: string;
  qty: number;
}

// ───────────────────────────── Handel ─────────────────────────────

export interface MerchantStockEntry {
  item: string;
  qty: number;
  /** Wird beim täglichen Auffüllen wieder auf qty gesetzt. */
  restock: boolean;
  /** Nur im Sortiment, wenn dieses Flag gesetzt ist. */
  requiresFlag?: string;
}

export interface MerchantDef {
  id: string;
  name: string;
  npc: string;
  /** Verkaufsaufschlag an den Spieler, ≥ 1.0 */
  sellMarkup: number;
  /** Ankaufsquote vom Spieler, ≤ 0.5 */
  buyRate: number;
  gold: number;
  /** Welche Kategorien der Händler ankauft. */
  buysCategories: ItemCategory[];
  /** Optional: nur diese Gegenstände (zusätzlich zu Kategorien) */
  buysItems?: string[];
  /** Optional: diese Gegenstände nie ankaufen */
  refusesItems?: string[];
  stock: MerchantStockEntry[];
  /** Preisänderungen durch Weltzustände (z. B. Stammgast, verärgert). Multiplikator auf sellMarkup; Endwert wird auf ≥ 1.0 begrenzt. */
  flagModifiers?: { flag: string; markup: number; label: string }[];
}

// ───────────────────────────── Bedingungen & Effekte ─────────────────────────────

export type QuestStatus = 'notStarted' | 'active' | 'completed' | 'failed';

export type Condition =
  | { flag: string; value?: string | number | boolean }
  | { notFlag: string }
  | { quest: string; status: QuestStatus | QuestStatus[] }
  | { quest: string; stage: string | string[] }
  | { hasItem: string; count?: number }
  | { notItem: string }
  | { gold: number }
  | { race: RaceId | RaceId[] }
  | { hour: [number, number] }
  /**
   * Der Gesprächspartner steht gerade an diesem Navigationsknoten (oder einem der Knoten; `camp.f*` = Präfix).
   * Nur in Gesprächen sinnvoll: Begrüßungen, die einen Ort voraussetzen, hängen am Ort und nicht an der Uhrzeit
   * (Version 2.23). Unterwegs und außerhalb von Gesprächen ist die Bedingung nie erfüllt.
   */
  | { npcAt: string | string[] }
  /**
   * Alle genannten Figuren stehen beim Gesprächspartner (in Rufweite, nicht unterwegs, wach). Für Szenen, in denen
   * mehrere sprechen: Sie finden nur statt, wenn die Beteiligten wirklich da sind (Version 2.23).
   */
  | { withNpcs: string[] }
  | { visited: string }
  | { notVisited: string }
  | { hpBelowMax: true }
  | { cursed: boolean }
  // ── Heldensystem (docs/SPEC_WELT.md §5.1) ──
  /** Klasse der Figur */
  | { class: ClassId | ClassId[] }
  /** Heldenstufe ≥ level */
  | { level: number }
  | { background: string | string[] }
  /** Die Figur hat dieses Talent (Klasse, Volk, Hintergrund oder Bonustalent) */
  | { talent: TalentId }
  /** Wert (Kraft/Geschick/Magie, inkl. Volk und Stufen) ≥ min */
  | { stat: StatId; min: number }
  /** Fähigkeit freigeschaltet (auch über die gleiche Wirkung: Drachenodem zählt als 'sparks') */
  | { hasAbility: AbilityId }
  /** Gruppe gelöst (vertrieben, beruhigt, zur Ruhe gebettet, Unterhandlung) */
  | { encounterDone: string }
  /** Ergebnis einer einmaligen Talent-Aktion (Dialog oder Welt): fehlt result → irgendein Ergebnis liegt vor */
  | { check: string; result?: 'success' | 'failure' }
  | { not: Condition }
  | { any: Condition[] }
  | { all: Condition[] };

export type ServiceKind = 'rest' | 'heal' | 'cure';

export type Effect =
  | { type: 'setFlag'; flag: string; value?: string | number | boolean }
  | { type: 'clearFlag'; flag: string }
  | { type: 'startQuest'; quest: string }
  | { type: 'setStage'; quest: string; stage: string }
  | { type: 'completeQuest'; quest: string; ending?: string }
  | { type: 'giveItem'; item: string; qty?: number }
  | { type: 'takeItem'; item: string; qty?: number }
  | { type: 'giveGold'; amount: number }
  | { type: 'takeGold'; amount: number }
  | { type: 'openTrade'; merchant: string }
  | { type: 'service'; service: ServiceKind; cost: number }
  | { type: 'notify'; text: string }
  | { type: 'sound'; id: string }
  | { type: 'setCurse'; value: boolean }
  // ── Heldensystem ──
  /** Erfahrungspunkte (Stufenaufstieg wird nur angezeigt, nicht automatisch ausgeführt) */
  | { type: 'giveXp'; amount: number; reason?: string }
  /** Heilung um feste Leben oder vollständig ('full'). `dice` entfällt (erste Welle), `never` für Altlast-Prüfungen. */
  | { type: 'heal'; amount: number | 'full'; dice?: never }
  /** Schaden (z. B. Sturz), kann ohnmächtig machen. `dice` entfällt (erste Welle). */
  | { type: 'damage'; amount: number; text?: string; dice?: never }
  /** Gruppe friedlich gelöst (vertrieben, beruhigt, zur Ruhe gebettet, Unterhandlung, Ritus) – EP aus EncounterDef.xp oder xp */
  | { type: 'resolveGroup'; encounter: string; how: ResolveHow; xp?: number }
  /** Gruppe bemerkt dich sofort und jagt dich */
  | { type: 'alertEncounter'; encounter: string };

/** Bedingung mit Begründung – Option wird sichtbar, aber deaktiviert angezeigt, wenn nicht erfüllt. */
export interface Requirement {
  cond: Condition;
  reason: string;
}

// ───────────────────────────── Heldensystem (RollBerry World, docs/SPEC_WELT.md) ─────────────────────────────

/** Heldenwerte (1–6) */
export type StatId = 'kraft' | 'geschick' | 'magie';
export const STAT_IDS: StatId[] = ['kraft', 'geschick', 'magie'];

/** Talente (Ja/Nein, keine Stufen) */
export type TalentId =
  | 'ueberreden' | 'taeuschen' | 'einschuechtern' | 'menschenkenntnis' | 'auftreten' | 'geschichte' | 'arkanes'
  | 'glaube' | 'natur' | 'heilkunde' | 'tiere' | 'faehrten' | 'spuersinn' | 'schleichen' | 'schloesser' | 'fallen' | 'steinkunde';

export type ClassId = 'fighter' | 'wizard' | 'rogue' | 'cleric' | 'ranger' | 'bard';

/** Werkzeuge (Besitz im Rucksack genügt) */
export type ToolId = 'thieves_tools';

/** Klassen- und Volksfähigkeiten (Tasten 1–4) */
export type AbilityId =
  | 'battle_cry' | 'stalwart' | 'unstoppable'
  | 'light' | 'sparks' | 'misty_step'
  | 'shadow' | 'distraction' | 'smoke_bomb'
  | 'healing_light' | 'turn_undead' | 'sanctuary'
  | 'track_sight' | 'soothe_beasts' | 'camouflage'
  | 'calming_song' | 'inspiration' | 'echo'
  /** Drachengeborene: wirkt wie Funkenflug */
  | 'dragon_breath';

/** Wirkungen von Gegenständen für alle (Weihwasser, Funkenpulver, Fleischköder, Rauchkugel) */
export type ItemAbilityId = 'holy_water' | 'spark_powder' | 'bait_meat' | 'smoke_ball';

/** Laufzeitwirkung (A setzt sie um). Gleiche Wirkung = gleicher Schlüssel (Drachenodem/Funkenpulver → 'sparks'). */
export type AbilityEffectId = Exclude<AbilityId, 'dragon_breath'> | 'bait';

/** Wie eine Gruppe friedlich gelöst wurde */
export type ResolveHow = 'scare' | 'calm' | 'ward' | 'parley' | 'rite';

/** Besonderheiten der Völker (passiv) */
export type PassiveId =
  | 'worldly' | 'keen_elf' | 'woodwalker' | 'dwarven_tough' | 'lucky' | 'tinker' | 'two_worlds' | 'fearsome' | 'fire_touched' | 'dragon_breath';

export interface TalentDef {
  id: TalentId;
  /** „Überreden“ */
  name: string;
  /** Ein Satz: wofür das Talent in der Welt taugt */
  description: string;
  /** Symbol (IconShape aus dem Bestand) und Farbe für die Oberfläche */
  icon: IconShape;
  color: string;
}

export interface StatDef {
  id: StatId;
  name: string;
  /** Kürzel für enge Anzeigen („KRA“) */
  short: string;
  description: string;
  color: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  /** weibliche Form für Anzeigen an der eigenen Figur („Kämpferin“) */
  nameF: string;
  /** Kurzbeschreibung für den Generator */
  description: string;
  /** Spielweise in einem Satz („Stellt sich in den Weg …“) */
  playstyle: string;
  /** Grundwerte Kraft/Geschick/Magie */
  stats: Record<StatId, number>;
  /** Leben-Bonus (Formel SPEC_WELT §2.1) */
  hpBonus: number;
  talents: TalentId[];
  /** Fähigkeiten in Freischaltreihenfolge (Stufe 1, 3, 5) */
  abilities: AbilityId[];
  /** Startausrüstung: ersetzt die Kleidung in diesen Slots (Rest aus dem Outfit); items in den Rucksack */
  kit: { equipment: EquipmentMap; items: ItemStack[] };
  /** Farbe und Symbol für die Oberfläche */
  color: string;
  icon: IconShape;
}

export interface BackgroundDef {
  id: string;
  name: string;
  /** weibliche Form für Anzeigen an der eigenen Figur („Soldatin“) */
  nameF: string;
  description: string;
  talents: TalentId[];
  /** Merkmal (Flag `bg.<id>` wird beim Spielstart gesetzt; Inhalte reagieren darauf) */
  feature: { name: string; description: string };
  items: ItemStack[];
  gold: number;
  color: string;
  icon: IconShape;
}

/** Heldenseite eines Volkes (ergänzt RaceDef aus src/data/races.ts) */
export interface RaceHeroDef {
  race: RaceId;
  /** +1 auf einen Wert */
  statBonus: Partial<Record<StatId, number>>;
  talents: TalentId[];
  /** Menschen: ein Talent frei wählbar */
  bonusTalent?: boolean;
  /** Zusätzliches Leben (Zwerge +4) */
  hpBonus?: number;
  passive: { id: PassiveId; name: string; description: string };
  /** Volksfähigkeit (Drachengeborene: Drachenodem ab Stufe 1) */
  ability?: AbilityId;
}

export interface AbilityDef {
  id: AbilityId;
  name: string;
  /** Was die Fähigkeit in der Welt bewirkt (für Heldenbogen/Tooltip) */
  description: string;
  /** Laufzeitwirkung (A) */
  effect: AbilityEffectId;
  /** Freischaltung: Klasse oder Volk und Stufe */
  unlock: { class?: ClassId; race?: RaceId; level: number };
  /** Abklingzeit in Sekunden Echtzeit (Grundwert; Stufe 2/4: −20 %) */
  cooldown: number;
  /** Dauer in Sekunden (Grundwert; Magie über 2: +10 % je Punkt; Stufe 2/4: +25 %) */
  duration?: number;
  /** Wirkradius in Metern (Magie über 2: +10 % je Punkt) */
  radius?: number;
  /** Reichweite in Metern (Wurf, Teleport, Kegel) */
  range?: number;
  /** Betroffene Kreaturarten (fehlt = alle bzw. nur der Held) */
  affects?: CreatureKind[];
  /** Löst Gruppen am Bau/Lager (SPEC_WELT §4.3) */
  resolves?: ResolveHow;
  /** Heilung: base + perMagie × Magie (Stufe 2/4: +25 %) */
  heal?: { base: number; perMagie: number };
  /** Lichtradius in Metern (Licht) */
  light?: number;
  /**
   * Stärke der Wirkung, je nach effect: Standhaft = Schadensfaktor (0.5), Inspiration = Tempo-Bonus (0.2),
   * Schatten = Faktor auf den Bemerk-Radius (0.2)
   */
  power?: number;
  /** Effekt-Kennung für die Darstellung (fx) */
  fx: string;
  /** Symbol (IconShape aus dem Bestand) und Farbe */
  icon: IconShape;
  color: string;
}

/** Wirkung eines Gegenstands (für alle Figuren) */
export interface ItemAbilityDef {
  id: ItemAbilityId;
  /** Gegenstands-ID */
  item: string;
  name: string;
  description: string;
  effect: AbilityEffectId;
  duration?: number;
  radius?: number;
  range?: number;
  affects?: CreatureKind[];
  resolves?: ResolveHow;
  fx: string;
  icon: IconShape;
  color: string;
}

export type CreatureKind = 'beast' | 'humanoid' | 'undead';

/** Wodurch eine Kreatur verscheucht/beruhigt/gebannt werden kann */
export type CreatureReaction = 'scare' | 'calm' | 'bait' | 'light' | 'fire' | 'smoke' | 'ward' | 'parley';

/** Modell der Kreatur (src/engine/monsters) */
export type MonsterModelKind =
  | 'goblin' | 'goblin_archer' | 'goblin_boss' | 'skeleton' | 'skeleton_archer' | 'skeleton_captain'
  | 'wolf' | 'dire_wolf' | 'worg' | 'rat' | 'spider' | 'spider_small';

export interface CreatureDef {
  id: string;
  name: string;
  /** Zusatz für die Anzeige, z. B. „Schreckenswolf“ */
  epithet?: string;
  model: MonsterModelKind;
  kind: CreatureKind;
  /** Bemerk-Radius in Metern (× Faktoren: Schleichen, Nacht, Licht, Schwierigkeit …) */
  noticeRadius: number;
  /** Tempo in m/s: gehen (ruhend/heimkehrend) und jagen */
  walkSpeed: number;
  chaseSpeed: number;
  /** Leben, die eine Berührung kostet (vor Schutz/Schwierigkeit) */
  touchDamage: number;
  /** Zusatzwirkung der Berührung: Verlangsamung (s); Gift (Zwerge: halber Schaden) */
  touchEffect?: { slow?: number; poison?: boolean };
  /** Worauf die Kreatur reagiert */
  reactsTo: CreatureReaction[];
  /** Fluchtdauer bei Verscheuchen (s), falls kürzer als die Fähigkeit (Graufell 6) */
  scareDuration?: number;
  /** Dauer des Bannens (s), falls kürzer (Hauptmann Varn 8) */
  wardDuration?: number;
  /** Anführer/Boss: Kampfschrei wirkt nicht (Krummzahn), Rudelführer */
  boss?: boolean;
  /** Verhaltensmerkmale für die Laufzeit (A) und Laute */
  traits: CreatureTrait[];
  /** Ruf beim Bemerken (Sprechblase), z. B. „Eindringling!“ */
  alertText?: string;
  /** Stimmungsvolle Beschreibung (Heldenbogen/Hinweise) */
  description: string;
}

export type CreatureTrait =
  | 'howls' | 'circles' | 'pack_leader' | 'companion' | 'flees_fast' | 'lurks_walls' | 'spins_webs'
  | 'shouts' | 'alarm_call' | 'throne' | 'creaks' | 'shambles' | 'patrols' | 'rests_at_rite';

export interface EncounterMonsterDef {
  /** Stabile Instanz-ID innerhalb der Gruppe */
  id: string;
  /** Kreatur-ID (src/data/hero/creatures.ts) */
  monster: string;
  pos: Vec2;
  yaw?: number;
  /** Eigener Name (z. B. „Graufell“, „Schattenfang“) */
  name?: string;
}

/** Gruppe von Kreaturen an einem Ort (Wolfsbau, Goblinlager, Gruft …) – SPEC_WELT §4.2 */
export interface EncounterDef {
  id: string;
  name: string;
  area: string;
  center: Vec2;
  monsters: EncounterMonsterDef[];
  /** Bemerk-Radius für alle Kreaturen der Gruppe (sonst CreatureDef.noticeRadius) */
  noticeRadius?: number;
  /** Kreaturen kehren heim, wenn der Spieler weiter als dieser Abstand vom Mittelpunkt ist */
  leashRadius: number;
  /** Bereich des Baus/Lagers (m) für Lösungen (Standard 12) */
  homeRadius?: number;
  /** Nur vorhanden, solange alle Bedingungen erfüllt sind (z. B. Nacht, Flag) */
  when?: Condition[];
  /** Erscheint erst bei gesetztem Flag (und jagt dann sofort, z. B. Gruftwächter) */
  ambushFlag?: string;
  /** Nach so vielen Tagen erneut besetzt (wiederkehrende Gruppe) */
  respawnDays?: number;
  /** EP bei friedlicher Lösung */
  xp?: number;
  /** Wodurch die Gruppe gelöst werden kann (fehlt/leer = nur Gefahr) */
  resolvedBy?: ResolveHow[];
  /** Effekte beim Lösen (einmal) */
  onResolve?: Effect[];
  /** Unterhandlung beim Betreten (Dialog statt Jagd), solange nicht geführt */
  parley?: { dialog: string; speaker: string; title: string; monster: string };
  /** Entfällt (erste Welle: Kampf) – `never`, damit Prüfungen auf Altlasten kompilieren */
  aggroRadius?: never;
  onDefeat?: never;
  music?: never;
}

/** Fallen (vor allem im Stollen) – SPEC_WELT §5.5 */
export interface TrapDef {
  id: string;
  name: string;
  area: string;
  pos: Vec2;
  /** Auslöseradius (m) */
  radius: number;
  kind: 'darts' | 'pit' | 'rockfall' | 'blade' | 'bell';
  /** Leben beim Auslösen (Glückspilz oder Geschick ≥ 4: halbiert) */
  damage: number;
  /** Weitere Folgen beim Auslösen (z. B. Glocke alarmiert eine Gruppe) */
  onTrigger?: Effect[];
  /** Entfällt (erste Welle: Würfel) – `never`, damit Prüfungen auf Altlasten kompilieren */
  detectDc?: never;
  disarmDc?: never;
  save?: never;
  damageType?: never;
}

/**
 * Schloss an Truhe, Tür oder Käfig – SPEC_WELT §5.4.
 * Schlüssel → offen. Talent (Standard 'schloesser') + Diebeswerkzeug → offen. Kraft ≥ breakKraft → aufgebrochen.
 * tinker: Gnome (Tüftler) öffnen mit Diebeswerkzeug auch ohne Talent.
 */
export interface LockDef {
  key?: string;
  /** Talent zum Öffnen mit Diebeswerkzeug (Standard 'schloesser') */
  talent?: TalentId;
  /** Kraft, ab der man das Schloss aufbrechen kann (fehlt = nicht aufbrechbar) */
  breakKraft?: number;
  /** Mechanismus: Gnome öffnen ihn mit Diebeswerkzeug */
  tinker?: boolean;
  /** Entfällt (erste Welle: Würfel) – `never`, damit Prüfungen auf Altlasten kompilieren */
  dc?: never;
  breakDc?: never;
}

/** Ein Weg einer Welt-Aktion: alle Bedingungen erfüllt → offen */
export interface WorldActionWay {
  requires: Condition[];
  /** Etikett, z. B. „[Kraft 4]“, „[Steinkunde]“ */
  label: string;
  /** Eigener Erfolgstext für diesen Weg (sonst successText) */
  text?: string;
  /**
   * Zusätzliche Effekte nur dieses Weges (nach den gemeinsamen `effects` der Aktion) – für Entscheidungen, bei denen
   * der gewählte Weg Folgen hat (z. B. das Sternenherz: Morgenlicht, Mauer, Handel oder Hüter).
   */
  effects?: Effect[];
}

/** Talent-/Wert-Aktion an einem Weltobjekt (SpecialDef.kind 'check' → `action`) – SPEC_WELT §5.3 */
export interface WorldActionDef {
  /** Wird in world.checks als 'success' gespeichert */
  id: string;
  /** „Felsbrocken wegschieben“ */
  prompt: string;
  /** Alternativen: eine erfüllte reicht (z. B. Kraft 4 ODER Steinkunde). Leer = ohne Hürde. */
  ways: WorldActionWay[];
  successText: string;
  /** Text, wenn kein Weg offensteht (nennt die Möglichkeiten) */
  blockedText: string;
  effects?: Effect[];
  /** Nur sichtbar/nutzbar, wenn erfüllt */
  when?: Condition[];
  hideAfterSuccess?: boolean;
  /** EP bei Erfolg (Standard CONFIG.hero.xp.check; 0 = keine) */
  xp?: number;
  /** Beliebig oft wiederholbar (z. B. „Wolfsbau beobachten“); sonst einmalig */
  repeatable?: boolean;
  /** Handlung über mehrere Sekunden (Ritus): Bewegung oder Berührung durch Kreaturen unterbricht */
  channel?: { seconds: number; text: string };
}

/** Dungeon aus ASCII-Karte (Silberstollen) */
export interface DungeonLayout {
  /** Kantenlänge einer Zelle in Metern */
  cell: number;
  /** Zeilen von Nord (oben) nach Süd; Zeichenlegende im Builder */
  map: string[];
  ceiling: number;
  /** Benannte Zonen (für Karte/HUD): Name und Zellbereich [x0, z0, x1, z1] */
  zones?: { name: string; rect: [number, number, number, number] }[];
}

// ───────────────────────────── Dialoge ─────────────────────────────

/**
 * Stimmung einer Sprechzeile (Mimik, Gesten, Farbe des Namensschilds). Fehlt sie, wird sie aus dem Text
 * abgeleitet (src/engine/character/mood.ts).
 */
export type DialogMood = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised' | 'thinking' | 'worried' | 'smug';

export interface TextVariant {
  when?: Condition[];
  text: string;
  /** Stimmung dieser Variante (überschreibt DialogNode.mood) */
  mood?: DialogMood;
}

export interface DialogOption {
  text: string;
  /** Option nur anzeigen, wenn alle Bedingungen erfüllt sind. */
  conditions?: Condition[];
  /** Option anzeigen, aber deaktiviert (mit Grund), wenn eine Anforderung fehlt. */
  requires?: Requirement[];
  effects?: Effect[];
  /** Zielknoten; 'end' beendet das Gespräch. Fehlt goto → 'end'. */
  goto?: string;
  /** Nach einmaliger Wahl ausblenden. */
  once?: boolean;
  /** Entfällt (erste Welle: Würfelprobe) → normale Option mit `requires: [{ cond: { talent }, reason }]` */
  check?: never;
}

export interface DialogNode {
  /** Sprechertext; Platzhalter {player}, {race}, {npc}, {gold}. Varianten: erste passende gewinnt. */
  text: string | TextVariant[];
  /** Beim Betreten des Knotens ausgeführte Effekte. */
  effects?: Effect[];
  options: DialogOption[];
  /** Stimmung des Sprechers (Mimik/Gesten/Darstellung); fehlt sie → aus dem Text abgeleitet */
  mood?: DialogMood;
  /**
   * Spricht in diesem Knoten eine andere Figur als der Gesprächspartner (Szenen mit mehreren, z. B. der Rat am
   * Feuer): deren NPC-ID. Namensschild, Stimme, Lippen und – wenn die Figur in der Nähe steht – die Kamera folgen
   * dem Sprecher (Version 2.23). Mehrere Sprecher in einem Text sind nicht erlaubt.
   */
  speaker?: string;
}

export interface DialogDef {
  id: string;
  npc: string;
  /**
   * Stimmung nur dort, wo sie am Knoten oder an der Textvariante steht; sonst „gelassen“. Ohne diese Angabe wird die
   * Stimmung aus dem Text geschätzt – bei Texten mit vielen Regieanweisungen lag die Schätzung oft daneben
   * („schweigen“ → aufgebracht, „allein“ → betrübt). Gesetzt bei den Gefährten (Version 2.23).
   */
  plainMood?: boolean;
  /** Einstiegsknoten: erster Eintrag mit erfüllten Bedingungen. */
  entries: { when?: Condition[]; node: string }[];
  nodes: Record<string, DialogNode>;
}

// ───────────────────────────── Quests ─────────────────────────────

export type ObjectiveDef =
  | { id: string; text: string; type: 'flag'; flag: string }
  | { id: string; text: string; type: 'item'; item: string; count: number }
  | { id: string; text: string; type: 'location'; location: string }
  /** Begegnung besiegt oder friedlich gelöst */
  | { id: string; text: string; type: 'encounter'; encounter: string };

export interface QuestStageDef {
  id: string;
  /** Tagebucheintrag beim Erreichen dieser Stufe. */
  journal: string;
  objectives: ObjectiveDef[];
  /** Automatischer Wechsel zur Folgestufe, sobald alle Ziele erfüllt sind. */
  next?: string;
}

export interface QuestReward {
  gold?: number;
  /** Erfahrungspunkte */
  xp?: number;
  items?: ItemStack[];
  flags?: string[];
}

export interface QuestEndingDef {
  title: string;
  journal: string;
  status: 'completed' | 'failed';
  reward?: QuestReward;
}

export interface QuestDef {
  id: string;
  title: string;
  giver: string;
  summary: string;
  stages: QuestStageDef[];
  /** Mögliche Ausgänge. 'default' wird benutzt, wenn completeQuest ohne ending aufgerufen wird. */
  endings: Record<string, QuestEndingDef>;
  /**
   * Schließt die Quest selbsttätig mit diesem Ende ab, sobald die Ziele ihrer letzten Stufe (ohne `next`) erfüllt sind
   * (z. B. Einstiegsauftrag). Ohne Angabe endet eine Quest nur über einen Dialog-Effekt.
   */
  autoEnding?: string;
}

// ───────────────────────────── NPCs ─────────────────────────────

export type Activity =
  | 'idle'
  | 'work_hammer'
  | 'work_stir'
  | 'work_hoe'
  | 'sweep'
  | 'pray'
  | 'sit'
  | 'sleep'
  | 'guard'
  | 'fish'
  | 'read'
  | 'drink'
  | 'wander';

export interface ScheduleEntry {
  /** Minute des Tages (0..1439), ab der dieser Eintrag gilt. */
  at: number;
  /** Navigationsknoten-ID (siehe Weltdaten). */
  node: string;
  activity: Activity;
  /** Für 'wander': weitere Knoten, zwischen denen gewechselt wird. */
  wander?: string[];
  /**
   * Eintrag gilt nur, solange die Bedingungen erfüllt sind – so verändert die Geschichte den Tageslauf (Version 2.22:
   * Yaevis wacht nachts am Mundloch, Allanon wartet dort vor der Wache am Sternenherz). Bei gleichem `at` gewinnt
   * der spätere Eintrag; bedingte Einträge stehen deshalb hinter den festen.
   */
  when?: Condition[];
}

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  appearance: Appearance;
  equipment: EquipmentMap;
  /** Kurzbiografie (Tagebuch → Personen) */
  bio: string;
  /** Beziehungen zu anderen Bewohnern (Tagebuch → Personen) */
  relations: string[];
  dialog: string;
  merchant?: string;
  schedule: ScheduleEntry[];
  /** NPC existiert nur, solange diese Bedingungen erfüllt sind (z. B. abgereist). */
  presentWhen?: Condition[];
  /** Stimmlage für Sprechgeräusche (0.5..1.5) */
  voice: number;
}

// ───────────────────────────── Welt / Regionen ─────────────────────────────

export type Vec2 = [number, number];

export type BuildingStyle = 'timber' | 'stone' | 'timber_stone' | 'barn' | 'temple' | 'tower' | 'mill' | 'stable' | 'granary' | 'hut';
export type RoofStyle = 'gable' | 'hip' | 'thatch' | 'lean' | 'cone' | 'none';

export interface BuildingDef {
  id: string;
  name: string;
  style: BuildingStyle;
  /** Mittelpunkt der Grundfläche (Welt x,z) */
  pos: Vec2;
  /** Drehung um Y in Radiant. Lokale +Z-Achse = Vorderseite mit Tür. */
  rot: number;
  /** Breite (lokal X) × Tiefe (lokal Z) in Metern */
  size: Vec2;
  /** Geschosse (1–3) */
  floors: number;
  roof: RoofStyle;
  roofColor: 'red' | 'brown' | 'slate' | 'thatch' | 'moss';
  wallColor: string;
  /** Tür an der Vorderseite: Versatz entlang lokal X */
  door: { offset: number; interior?: string; lockedText?: string; spawn?: string };
  chimneys?: Vec2[];
  /** Anbauten: lokale Mittelpunkte + Größe */
  annexes?: { pos: Vec2; size: Vec2; height: number; roof: RoofStyle }[];
  /** Aushängeschild */
  sign?: { icon: 'mug' | 'anvil' | 'mortar' | 'sack' | 'cross' | 'horseshoe' | 'scroll' | 'fish' | 'wheat'; text: string };
  /** Leuchtende Fenster nachts: Variante 0..2 (unterschiedliche "Schlafenszeiten") */
  lightVariant: number;
  /** Besondere Merkmale */
  extras?: ('bell_tower' | 'water_wheel' | 'forge_annex' | 'dovecote' | 'balcony' | 'tower' | 'steps' | 'porch' | 'flower_boxes' | 'open_front' | 'stilts')[];
}

export interface PropDef {
  id?: string;
  type: string;
  pos: Vec2;
  rot?: number;
  scale?: number;
  /** Höhe über Boden (optional) */
  y?: number;
  variant?: number;
  color?: string;
  /** Für lineare Objekte (Zaun, Mauer, Hecke): Punktliste in Weltkoordinaten */
  points?: Vec2[];
}

export interface PickupDef {
  id: string;
  item: string;
  qty: number;
  area: string;
  pos: Vec2;
  y?: number;
  /** Versteckt: gefunden in 6 m mit Talent Spürsinn, als Waldelf oder (im Stollen) als Zwerg; Fährtensicht zeigt es (SPEC_WELT §5.6) */
  hidden?: boolean;
  /** Entfällt (erste Welle) → hidden */
  hiddenDc?: never;
}

export interface ChestDef {
  id: string;
  name: string;
  area: string;
  pos: Vec2;
  rot: number;
  y?: number;
  contents: ItemStack[];
  /** Benötigter Schlüssel (Gegenstands-ID) – veraltet, bevorzugt lock.key */
  key?: string;
  /** Schloss (Diebeswerkzeug/Schlüssel/Aufbrechen) */
  lock?: LockDef;
  /** Versteckt (wie PickupDef.hidden) */
  hidden?: boolean;
  /** Entfällt (erste Welle) → hidden */
  hiddenDc?: never;
  /** Wem die Truhe gehört (Truhe darf dann nicht durchsucht werden) */
  ownerText?: string;
  model?: 'chest' | 'crate' | 'barrel' | 'sarcophagus';
}

export interface ReadableDef {
  id: string;
  title: string;
  area: string;
  pos: Vec2;
  rot: number;
  y?: number;
  kind: 'sign' | 'board' | 'book' | 'tablet' | 'letter';
  /** Text in Absätzen, \n\n trennt Absätze */
  text: string;
  /** Effekte beim Lesen (z. B. Quest-Flag setzen) */
  effects?: Effect[];
  /** Bei kind 'sign' wird kein eigenes Modell erzeugt, wenn modelless=true */
  modelless?: boolean;
}

export interface LocationDef {
  id: string;
  name: string;
  area: string;
  pos: Vec2;
  radius: number;
  /** Auf der Karte anzeigen */
  mapLabel?: boolean;
}

export interface NavNodeDef {
  id: string;
  area: string;
  pos: Vec2;
  /** Blickrichtung für Aktivitäten (Radiant, 0 = +Z) */
  yaw?: number;
  /** Für Sitz-/Arbeitsplätze: Höhe über Boden */
  y?: number;
  /** Sitz ohne Lehne (Klotz, Hocker): Wer hier sitzt, dreht sich im Sitzen zum Gesprächspartner (Version 2.23) */
  swivel?: boolean;
}

export interface SpawnDef {
  id: string;
  area: string;
  pos: Vec2;
  yaw: number;
}

/** Tür-/Übergangsverbindung zwischen zwei Bereichen */
export interface PortalDef {
  id: string;
  /** Seite A (z. B. Außenbereich) */
  a: { area: string; pos: Vec2; yaw: number; spawn: string };
  /** Seite B (z. B. Innenraum) */
  b: { area: string; pos: Vec2; yaw: number; spawn: string };
  label: string;
  /** Benötigtes Flag zum Benutzen (z. B. geöffnetes Siegel) */
  requiresFlag?: string;
  lockedText?: string;
  /** Schloss auf Seite a (Diebeswerkzeug/Schlüssel/Aufbrechen); geöffnet → world.unlocked enthält portal.id */
  lock?: LockDef;
  /**
   * Begehbarer Übergang (Treppe, Schacht): betritt die Spielfigur das Auslöse-Rechteck einer Seite mit der
   * Fußhöhe im Bereich [minY, maxY], wechselt sie ohne Tastendruck zur anderen Seite. Rechteck: Mitte, halbe
   * Ausdehnung, Drehung (wie Collider). `requiresFlag`/`lock` gelten weiterhin.
   */
  walk?: { a?: WalkTrigger; b?: WalkTrigger };
  /** Übergang über eine Treppe (keine Tür: kein Türgeräusch, keine Türanimation) */
  stairs?: boolean;
  /**
   * Kletterübergang (Seil in einem Schacht): eigene Beschriftung je Seite, keine Tür. `requiresFlag` gilt hier auf
   * beiden Seiten, und solange das Flag fehlt, gibt es den Übergang als Interaktionsziel gar nicht (Version 2.22).
   */
  climb?: { a: string; b: string };
}

export interface WalkTrigger {
  pos: Vec2;
  hw: number;
  hd: number;
  rot: number;
  minY?: number;
  maxY?: number;
}

export interface InteriorFurniture {
  type: string;
  pos: Vec2;
  rot?: number;
  y?: number;
  variant?: number;
  scale?: number;
  color?: string;
}

export interface InteriorLight {
  pos: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
  flicker?: boolean;
}

export interface InteriorDef {
  id: string;
  name: string;
  /** Raumgröße (Breite X × Tiefe Z) */
  size: Vec2;
  height: number;
  floor: 'wood' | 'stone' | 'flagstone' | 'dirt';
  walls: 'plaster_timber' | 'stone' | 'wood' | 'cave';
  /** Trennwände mit Durchgängen: Strecke von a nach b, Durchgang bei doorAt (0..1) */
  partitions?: { a: Vec2; b: Vec2; doorAt?: number; doorWidth?: number }[];
  furniture: InteriorFurniture[];
  lights: InteriorLight[];
  /** Fenster (Tageslicht) an Wänden: 'n'|'s'|'e'|'w', Versatz entlang der Wand */
  windows: { wall: 'n' | 's' | 'e' | 'w'; offset: number }[];
  ambient: 'tavern' | 'shop' | 'forge' | 'herbs' | 'temple' | 'home' | 'hall' | 'crypt' | 'mine';
  /** Dungeon statt Rechteckraum (size = Ausdehnung der Karte) */
  dungeon?: DungeonLayout;
  /** Aussparungen im Boden (Treppenschacht im Obergeschoss): Mitte x/z, Breite w (X) × Tiefe d (Z) */
  floorHoles?: { x: number; z: number; w: number; d: number }[];
  /** Eingang in der Südwand: 'door' (Standard) oder 'none' (Obergeschoss ohne Außentür) */
  entrance?: 'door' | 'none';
}

export interface AreaDef {
  id: string;
  name: string;
  kind: 'exterior' | 'interior';
  interior?: InteriorDef;
}

export type GroundKind = 'grass' | 'road' | 'path' | 'cobble' | 'field' | 'water' | 'forest' | 'rock' | 'sand' | 'farm' | 'meadow';

export interface TerrainLayout {
  /** Seitenlänge des Terrain-Meshes (m), zentriert um 0,0 */
  size: number;
  /** Rasterauflösung (Stützpunkte pro Seite) */
  resolution: number;
  /** Halbe Kantenlänge des begehbaren Bereichs */
  playExtent: number;
  baseHeight: number;
  waterLevel: number;
  river: { points: Vec2[]; width: number; depth: number };
  roads: { id: string; points: Vec2[]; width: number; kind: 'road' | 'path' | 'trail' }[];
  plazas: { pos: Vec2; radius: number }[];
  /** Ebnet Flächen auf baseHeight (+height) ein */
  flats: { pos: Vec2; radius: number; height?: number; falloff: number }[];
  hills: { pos: Vec2; radius: number; height: number; flatTop?: number }[];
  forests: { id: string; polygon: Vec2[]; density: number; kinds: ('oak' | 'fir' | 'birch')[] }[];
  clearings: { pos: Vec2; radius: number }[];
  fields: { id: string; polygon: Vec2[]; crop: 'wheat' | 'cabbage' | 'soil' | 'pasture' | 'vegetables' | 'herbs' }[];
  /** Anzahl frei verteilter Einzelbäume auf Wiesen */
  meadowTrees: number;
  /** Begehbare Stege/Brücken. Deckhöhe: lerp(h(a)+lift, h(b)+lift, t) + hump·sin(πt) (siehe world/heightfield.ts) */
  decks: { id: string; a: Vec2; b: Vec2; width: number; hump: number; lift: number; kind: 'stone_bridge' | 'wood_pier'; /** waagerecht auf Höhe von a */ flat?: boolean }[];
}

export interface BedDef {
  id: string;
  area: string;
  pos: Vec2;
  rot: number;
  /** Nur nutzbar, wenn dieses Flag gesetzt ist (z. B. Zimmer gemietet) */
  requiresFlag?: string;
  /** Text, wenn nicht nutzbar */
  deniedText: string;
}

/** Sonderinteraktionen, deren Logik in Weltskripten liegt (Runensteine, Brunnen …) */
export interface SpecialDef {
  id: string;
  kind: 'rune_stone' | 'brambles' | 'fountain' | 'well' | 'pedestal' | 'standing_stone' | 'sarcophagus' | 'shrine' | 'check' | 'bones' | 'cage';
  area: string;
  pos: Vec2;
  rot?: number;
  y?: number;
  label: string;
  variant?: string;
  /** kind 'check': Talent-/Wert-Aktion (SPEC_WELT §5.3) */
  action?: WorldActionDef;
  /** Entfällt (erste Welle: Würfelprobe) → action */
  check?: never;
  /** Darstellung für kind 'check' (z. B. 'tracks', 'cart_wreck', 'ledge', 'beam', 'boulder', 'gate', 'loose_stones', 'den') */
  model?: string;
  /** kind 'cage': Schloss; geöffnet → world.unlocked enthält die ID, dann werden `effects` ausgeführt */
  lock?: LockDef;
  /** Effekte beim Öffnen (cage) bzw. bei Benutzung (bones) */
  effects?: Effect[];
  /** Nur vorhanden/benutzbar, wenn erfüllt */
  when?: Condition[];
}

export interface RegionDef {
  id: string;
  name: string;
  terrain: TerrainLayout;
  areas: AreaDef[];
  beds: BedDef[];
  specials: SpecialDef[];
  buildings: BuildingDef[];
  props: PropDef[];
  pickups: PickupDef[];
  chests: ChestDef[];
  readables: ReadableDef[];
  locations: LocationDef[];
  navNodes: NavNodeDef[];
  navLinks?: [string, string][];
  spawns: SpawnDef[];
  portals: PortalDef[];
  /** Start-Spawn eines neuen Spiels */
  startSpawn: string;
  /** Nutztiere: Art, Gehege (Polygon im Außenbereich) und Anzahl */
  herds?: { kind: 'horse' | 'sheep' | 'chicken' | 'fox'; area: Vec2[]; count: number }[];
  /** Monsterbegegnungen */
  encounters?: EncounterDef[];
  /** Fallen */
  traps?: TrapDef[];
}
