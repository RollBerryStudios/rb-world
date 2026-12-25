/**
 * Zentrale Spielkonfiguration. Alle Balancing-Werte an einer Stelle.
 */
export const CONFIG = {
  title: 'RollBerry World',
  /** Version des Speicherformats. Bei Änderungen erhöhen und Migration in systems/save.ts ergänzen. */
  saveVersion: 2,
  /** Startgold eines neuen Spiels */
  startGold: 60,
  inventory: {
    /** Rucksackplätze ohne Rassenbonus */
    baseSlots: 24,
    /** Standard-Stapelgröße stapelbarer Gegenstände */
    defaultMaxStack: 20,
  },
  time: {
    /** Spielminuten pro Echtzeitsekunde (1 → ein Tag dauert 24 Minuten) */
    gameMinutesPerSecond: 1,
    startDay: 1,
    startMinute: 9 * 60 + 30,
    sunrise: 6 * 60,
    sunset: 20 * 60,
    /** Uhrzeit, zu der man nach dem Schlafen aufwacht */
    wakeMinute: 7 * 60,
    /** Uhrzeit des täglichen Händler-Auffüllens */
    restockMinute: 6 * 60,
  },
  player: {
    baseMaxHp: 100,
    baseMaxStamina: 100,
    walkSpeed: 2.4,
    runSpeed: 5.6,
    staminaDrain: 13,
    staminaRegen: 16,
    /** Unter diesem Wert kann nach Erschöpfung nicht gerannt werden */
    exhaustedThreshold: 25,
    jumpSpeed: 4.4,
    gravity: 15,
    /** Tempo-Multiplikator bei überladenem Rucksack */
    overloadedSpeed: 0.75,
  },
  curse: {
    /** Lebenspunktverlust pro Spielminute bei Fluch (Anteil der maximalen TP) */
    hpFractionPerMinute: 0.004,
    /** Untergrenze, bis zu der der Fluch Lebenspunkte raubt (Anteil des Maximums) */
    floor: 0.25,
    staminaRegenFactor: 0.5,
  },
  faint: {
    goldLossFraction: 0.1,
    /** Anteil der maximalen TP nach dem Erwachen */
    hpAfterFraction: 0.5,
    hoursPassed: 4,
  },
  camera: {
    minDistance: 1.4,
    maxDistance: 10,
    defaultDistance: 4.8,
    interiorMaxDistance: 4.2,
    sensitivity: 0.0042,
  },
  interaction: {
    range: 2.7,
    npcRange: 3.2,
  },
  autosaveIntervalSec: 180,
  /** Heldensystem (docs/SPEC_WELT.md §2–§5) */
  hero: {
    /** Erfahrungspunkte für Stufe 1–5 */
    xpTable: [0, 250, 650, 1200, 2000],
    maxLevel: 5,
    /** Wertebereich Kraft/Geschick/Magie */
    statMin: 1,
    statMax: 6,
    /** Leben = base + Klassenbonus + perKraft × Kraft + perLevel × (Stufe − 1) (+ Volk, Segen, Gegenstände) */
    hp: { base: 20, perKraft: 2, perLevel: 4, blessing: 5 },
    /** Faktoren auf den Bemerk-Radius der Kreaturen (SPEC_WELT §4.1) */
    notice: {
      /** Schleichen (Taste X) */
      sneak: 0.5,
      /** Schleichen mit Talent „Schleichen“ */
      sneakTalent: 0.35,
      /** Waldgänger schleichend im Wald */
      sneakWoodwalker: 0.25,
      run: 1.4,
      /** nachts (außer Untote) */
      night: 0.8,
      /** Elfensinne */
      keenElf: 0.85,
      /** Licht/Fackel an (außer Magier-Licht) */
      light: 1.2,
    },
    /** Schaden durch Kreaturen × (1 − protectionFactor × Schutz) */
    protectionFactor: 0.08,
    maxProtection: 6,
    /** Zwerge (Zäh): Faktor auf Gift-Schaden (Spinnen) */
    dwarfPoisonFactor: 0.5,
    /** Fallen: halber Schaden ab diesem Geschick (oder Glückspilz) */
    trapDodgeGeschick: 4,
    /** Fallen werden in diesem Abstand automatisch entdeckt (mit Talent/Volk) */
    trapDetectRadius: 5,
    /** Verstecke werden in diesem Abstand gefunden (Spürsinn, Waldelf, Zwerg im Stollen) */
    hiddenFindRadius: 6,
    /** Standard-Bereich eines Baus/Lagers (m), falls EncounterDef.homeRadius fehlt */
    defaultHomeRadius: 12,
    /** Erfahrungspunkte (Standardwerte) */
    xp: { location: 25, check: 15, lock: 15, trapDisarm: 20, hiddenFind: 10, group: 100 },
    /** Fähigkeiten: Stufe 2 und 4 → Abklingzeit × cooldown, Wirkung × power; Magie über magieBase → +magieStep je Punkt */
    abilityUpgrade: { levels: [2, 4], cooldown: 0.8, power: 1.25, magieBase: 2, magieStep: 0.1 },
    /** Furchteinflößend (Orks): Fluchtdauer bei Kampfschrei × */
    fearsomeFactor: 1.5,
    /** Weltgewandt (Menschen): Preisfaktor beim Kaufen */
    worldlyDiscount: 0.95,
    /** Schwierigkeit: Faktoren auf Kreaturschaden und Bemerk-Radius */
    difficulty: {
      story: { damage: 0.5, notice: 0.8 },
      normal: { damage: 1, notice: 1 },
      hard: { damage: 1.3, notice: 1.15 },
    },
  },
  trade: {
    /** Verkaufspreise an Spieler sind nie niedriger als der Grundwert */
    minSellFactor: 1.0,
    /** Ankaufspreise vom Spieler nie höher als dieser Anteil vom Grundwert */
    maxBuyFactor: 0.5,
    /** Händlergold erholt sich täglich um diesen Anteil seines Grundbetrags */
    dailyGoldRecovery: 0.5,
  },
} as const;
