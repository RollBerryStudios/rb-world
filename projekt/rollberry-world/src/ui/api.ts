import type { Appearance, ClassId, EquipSlot, EquipmentMap, ItemStack, RaceId, StatId, TalentId } from '../data/types';
import type { SfxId } from '../engine/audio';
import type { QuestEvent } from '../systems/quests';
import type { SaveMeta, SlotId } from '../systems/save';
import type { ActionResult, DerivedStats, GameState, JournalEntry } from '../systems/state';

/**
 * Vertrag zwischen Spiel (Game) und Bedienoberfläche (UI).
 * - Das Spiel implementiert `UIGameApi` und ruft Methoden von `UIController` auf.
 * - Die UI implementiert `UIController`, liest Zustand nur über `UIGameApi` und löst Aktionen nur darüber aus.
 */

export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  masterVolume: number; // 0..1
  musicVolume: number;
  ambientVolume: number;
  effectsVolume: number;
  /** Wirksame Grafikqualität (bei `autoQuality` die automatisch gewählte Stufe) */
  quality: Quality;
  /**
   * „Automatisch“: Qualität nach erkannter Grafikleistung, zur Laufzeit ggf. abgestuft (Standard für neue
   * Spieler). Fehlt das Feld (ältere Werkzeuge), gilt die manuelle Wahl in `quality`.
   */
  autoQuality?: boolean;
  /** Auflösungsfaktor 0.5..1 (× gedeckeltes devicePixelRatio je Qualität) */
  renderScale: number;
  /** Sichtfeld in Grad 50..90 */
  fov: number;
  /** 0.25..3 */
  mouseSensitivity: number;
  invertY: boolean;
  showCompass: boolean;
  /** Übersichtskarte (rund, oben rechts) im HUD zeigen */
  showMinimap: boolean;
  showFps: boolean;
  /** Gefahr durch Kreaturen: 'story' Entspannt (halber Schaden, später bemerkt), 'normal', 'hard' Gefährlich */
  difficulty: 'story' | 'normal' | 'hard';
  /** Auflösung automatisch an die Bildrate anpassen */
  adaptiveResolution: boolean;
  /** Filmische Dialogkamera */
  cinematicDialog: boolean;
  /** Kantenglättung per 4× MSAA statt FXAA (nur Hoch; schärfer, aber deutlich teurer). Fehlt = aus */
  msaa?: boolean;
  /** Umgebungsverdeckung: weiche Schatten in Ecken und unter Gegenständen (nur Hoch). Fehlt = an */
  ambientOcclusion?: boolean;
  /** Tastenbelegung: Tastencode je Aktion (systems/keymap.ts). Fehlt = Standardbelegung */
  keys?: Record<string, string>;
  /** Textgeschwindigkeit in Dialogen */
  textSpeed: 'slow' | 'normal' | 'fast' | 'instant';
  /**
   * Bildrate: 'auto' = 60, im Akkubetrieb und bei dauerhaft unter ≈ 48 Bildern/s gleichmäßige 30; sonst fest 30/60
   * oder unbegrenzt ('off' = Bildwiederholrate). Fehlt = 'auto'
   */
  frameLimit?: 'auto' | '30' | '60' | 'off';
  /** Beim Wechsel in ein anderes Fenster/Tab das Pausenmenü öffnen (Fehlt = an) */
  pauseOnBlur?: boolean;
  /** Tipps beim ersten Mal anzeigen (Fehlt = an) */
  showHints?: boolean;
  /** Größe der Oberfläche (Schrift, Fenster, HUD) relativ zur automatischen Größe: 0,85–1,3 (Fehlt = 1) */
  uiScale?: number;
  /** Rennen per Tastendruck umschalten statt Umschalt gedrückt halten (Fehlt = aus) */
  runToggle?: boolean;
  /** Blitze bei Gewitter abschwächen (Lichtempfindlichkeit; Fehlt = aus) */
  reduceFlashes?: boolean;
}

export type NotifyKind = 'info' | 'success' | 'warning' | 'error' | 'item' | 'gold' | 'quest' | 'discover' | 'save' | 'hint';

export interface PromptInfo {
  /** z. B. „Mit Berthold sprechen“ */
  text: string;
  /** Taste, z. B. „E“ */
  key: string;
  /** false → grau, mit Begründung in `hint` (z. B. „Zu weit entfernt“) */
  enabled: boolean;
  hint?: string;
  /** Zweite Zeile (z. B. Rolle des NPCs) */
  sub?: string;
}

export interface HudData {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  gold: number;
  day: number;
  minute: number;
  /** Anzeigename des aktuellen Ortes/Bereichs */
  place: string;
  cursed: boolean;
  overloaded: boolean;
  exhausted: boolean;
  /** Spielerblickrichtung (yaw, Radiant, 0 = +Z = Süden) für den Kompass */
  heading: number;
  /** Standort für die Übersichtskarte (im Innenraum: Lage des Gebäudes) und Ausrichtung der Spielfigur */
  pos: { x: number; z: number; yaw: number };
  /** Kompassmarken: Richtung (yaw vom Spieler aus) und Typ */
  /** Kompassmarken; `dist` in Metern (Beschriftung beim Blick darauf) */
  compass: { yaw: number; label: string; kind: 'quest' | 'location' | 'npc'; dist?: number }[];
  /** Verfolgte Quest (Titel + aktuelle Ziele) oder null */
  tracked: { title: string; objectives: { text: string; done: boolean; progress?: string }[] } | null;
  isInterior: boolean;
  fps?: number;
  /** Obergrenze der Bildrate (0 = unbegrenzt) */
  fpsCap?: number;
  // ── Held ──
  level: number;
  xp: number;
  /** EP-Schwelle der aktuellen Stufe und der nächsten (null auf Höchststufe) */
  xpPrev: number;
  xpNext: number | null;
  levelUpReady: boolean;
  /** Klassenname für die Anzeige */
  className: string;
  /** Schutz aus der Ausrüstung */
  protection: number;
  /** Schleichen aktiv (Taste X) */
  sneaking: boolean;
  /** Von Kreaturen bemerkt / gejagt */
  noticed: boolean;
  /** Bedrohung 0..1 (nächste jagende Kreatur, für Vignette/Herzschlag) */
  danger: number;
  /** Fähigkeitenleiste */
  abilities: AbilitySlotUI[];
  /** Noch gesperrte Fähigkeiten mit Freischalt-Stufe und künftiger Taste (Vorschau in der Leiste) */
  abilityPreview?: { key: string; name: string; level: number }[];
  /** Name der Spielfigur (Kopfzeile der Lebensanzeige) */
  heroName?: string;
  /** Laufende Wirkungen (Kurzlabel, Restsekunden) */
  effects: { id: string; label: string; remaining: number }[];
}

export interface DialogViewUI {
  npcId: string;
  npcName: string;
  npcTitle: string;
  text: string;
  options: {
    index: number;
    text: string;
    enabled: boolean;
    reason?: string;
    /** Etikett einer Talent-/Wert-/Klassen-/Volks-/Hintergrundoption, z. B. „Überreden“, „Kraft 3“ */
    tag?: { label: string; kind: 'talent' | 'stat' | 'class' | 'race' | 'background' };
    /** Symbol (Handel, Auftrag, Abschied …) */
    icon?: string;
    /** Bereits erkundete Antwort */
    seen?: boolean;
  }[];
  /** Name der Spielfigur (Gesprächsverlauf) */
  playerName?: string;
  /** Stimmung des Sprechers (für Mimik/Darstellung) */
  mood?: string;
  /** Volk des Sprechers (Anzeige) */
  npcRace?: string;
}

export interface TradeOfferUI {
  item: string;
  qty: number;
  price: number;
}

export interface TradeSellableUI {
  item: string;
  qty: number;
  price: number;
  allowed: boolean;
  reason?: string;
}

export interface QuestUI {
  id: string;
  title: string;
  giver: string;
  summary: string;
  status: 'active' | 'completed' | 'failed';
  endingTitle?: string;
  objectives: { id: string; text: string; done: boolean; current?: number; target?: number }[];
  journal: JournalEntry[];
}

export interface PersonUI {
  id: string;
  name: string;
  title: string;
  raceName: string;
  bio: string;
  relations: string[];
}

export interface MapInfo {
  /** Weltausdehnung der Karte (Quadrat, zentriert um 0,0) in Metern, z. B. 340 */
  extent: number;
  /** Vorgerendertes Kartenbild (Draufsicht, Norden oben, x nach rechts, z nach unten), deckt [-extent/2, extent/2]² ab */
  image: HTMLCanvasElement;
  locations: { id: string; name: string; x: number; z: number; discovered: boolean }[];
  /** `label`: Kurzname einer Anlaufstelle (Taverne, Schmiede …), auf der Karte immer beschriftet */
  buildings: { id: string; name: string; x: number; z: number; w: number; d: number; rot: number; enterable: boolean; label?: string }[];
  player: { x: number; z: number; yaw: number } | null;
  /** Spieler in Innenraum: Name des Gebäudes und dessen Weltposition */
  interior: { name: string; x: number; z: number } | null;
  questMarkers: { x: number; z: number; label: string }[];
}

// ───────────────────────────── Helden (Volk, Klasse, Hintergrund) ─────────────────────────────

/** Auswahl im Charaktergenerator (und bei der Nachrüstung alter Spielstände) */
export interface NewCharacterHero {
  classId: ClassId;
  background: string;
  /** Nur Menschen: ein frei wählbares Talent */
  bonusTalent?: TalentId;
}

export interface HeroStatUI {
  id: StatId;
  /** „Kraft“ */
  label: string;
  value: number;
  max: number;
  /** Aufschlüsselung */
  fromClass: number;
  fromRace: number;
  fromLevels: number;
  /** Wofür der Wert gut ist */
  description: string;
}

export interface HeroTalentUI {
  id: TalentId;
  name: string;
  description: string;
  /** Herkunft, z. B. „Klasse“, „Volk“, „Hintergrund“ */
  sources: string[];
}

export interface HeroAbilityUI {
  id: string;
  name: string;
  description: string;
  /** Taste 1–4 oder null (noch nicht freigeschaltet) */
  key: string | null;
  cooldown: number;
  unlocked: boolean;
  /** Freischaltstufe */
  level: number;
  icon: string;
}

export interface HeroSheetUI {
  name: string;
  raceName: string;
  className: string;
  classId: ClassId;
  backgroundName: string;
  backgroundFeature: { name: string; description: string };
  level: number;
  xp: number;
  xpPrev: number;
  xpNext: number | null;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  stats: HeroStatUI[];
  /** Schutz aus der Ausrüstung (verringert Schaden durch Kreaturen) */
  protection: number;
  talents: HeroTalentUI[];
  abilities: HeroAbilityUI[];
  /** Besonderheiten von Volk und Hintergrund */
  passives: { name: string; description: string; source: string }[];
  levelUpReady: boolean;
  needsSetup: boolean;
}

export interface LevelUpUI {
  from: number;
  to: number;
  className: string;
  /** Leben-Zuwachs */
  hpGain: number;
  /** Werte, von denen einer +1 erhält (max beachten) */
  stats: { id: StatId; label: string; value: number; max: number }[];
  /** Neue Fähigkeit (Stufe 3/5) */
  newAbility?: { name: string; description: string };
  /** Verbesserungen bestehender Fähigkeiten (Stufe 2/4) */
  upgrades: string[];
}

export interface LevelUpChoice {
  stat: StatId;
}

/** Ein Platz der Fähigkeitenleiste (Klassenfähigkeit oder Gegenstand) */
export interface AbilitySlotUI {
  id: string;
  name: string;
  /** Taste: 1–4 Fähigkeiten, 5–8 Gegenstände */
  key: string;
  icon: string;
  kind: 'ability' | 'item';
  /** 0 = bereit, 1 = gerade benutzt */
  cooldown: number;
  /** Restzeit der Abklingzeit in Sekunden */
  remaining: number;
  /** Laufende Wirkung 0..1 (Rest der Dauer), 0 = keine */
  active: number;
  enabled: boolean;
  reason?: string;
  /** Gegenstände: Anzahl */
  qty?: number;
  description: string;
}

export interface CreatorPreviewApi {
  /** Zeigt die Figur im Vorschau-Studio (im Haupt-Canvas hinter der UI) */
  setCharacter(appearance: Appearance, equipment: EquipmentMap): void;
  rotateBy(radians: number): void;
  /** positiv = heranzoomen */
  zoomBy(delta: number): void;
  /** Zoom-Fokus: ganzer Körper oder Gesicht */
  focus(target: 'body' | 'face'): void;
  setAnimation(anim: 'idle' | 'walk' | 'run' | 'talk'): void;
}

export interface UIGameApi {
  // ── Zustand ─────────────────────────────────────────────
  getState(): GameState | null;
  getStats(): DerivedStats | null;
  /** Rucksackkapazität und belegte Plätze */
  getCapacity(): { used: number; capacity: number } | null;
  version: string;

  // ── Hauptmenü / Spielstände ─────────────────────────────
  hasContinue(): boolean;
  continueGame(): Promise<ActionResult>;
  startNewGame(opts: { name: string; appearance: Appearance; outfitId: string; hero: NewCharacterHero }): Promise<ActionResult>;
  /** Spielstände; `thumb`: kleines Vorschaubild (data:-URL), falls vorhanden */
  listSaves(): { id: SlotId; label: string; meta: SaveMeta | null; error?: string; thumb?: string }[];
  saveTo(slot: SlotId): ActionResult;
  loadFrom(slot: SlotId): Promise<ActionResult>;
  deleteSave(slot: SlotId): void;
  /** Liefert JSON-Text und Dateinamen des aktuellen Spielstands */
  exportSave(): { filename: string; content: string } | null;
  /** Lädt einen exportierten Spielstand direkt ins Spiel */
  importSave(text: string): Promise<ActionResult>;
  quitToMenu(): void;
  isInGame(): boolean;

  // ── Einstellungen ───────────────────────────────────────
  getSettings(): Settings;
  updateSettings(partial: Partial<Settings>): void;
  resetSettings(): void;

  // ── Charaktererstellung ─────────────────────────────────
  preview: CreatorPreviewApi;
  /** Wechselt das Spiel in den Erstellungsmodus (Studio-Szene) bzw. zurück ins Hauptmenü */
  enterCreator(): void;
  leaveCreator(): void;

  // ── Held ────────────────────────────────────────────────
  /** Prüft eine Auswahl (Klasse, Hintergrund, Bonustalent) für ein Volk */
  validateHero(hero: NewCharacterHero, race: Appearance['race']): ActionResult;
  /** Vorschau des Heldenbogens im Generator (Stufe 1, Startausrüstung) */
  heroPreview(hero: NewCharacterHero, appearance: Appearance, outfitId: string): HeroSheetUI;
  heroSheet(): HeroSheetUI | null;
  /** Alter Spielstand: Klasse/Hintergrund nachträglich festlegen */
  completeSetup(hero: NewCharacterHero): ActionResult;
  levelUpPreview(): LevelUpUI | null;
  levelUp(choice: LevelUpChoice): ActionResult;
  /** Fähigkeit oder Gegenstand der Leiste benutzen (wie Tasten 1–6) */
  useAbility(id: string): ActionResult;

  // ── Inventar ────────────────────────────────────────────
  equip(itemId: string): ActionResult;
  unequip(slot: EquipSlot): ActionResult;
  useItem(itemId: string): ActionResult;
  dropItem(itemId: string, qty: number): ActionResult;
  canDropOrSell(itemId: string): ActionResult;

  // ── Handel ──────────────────────────────────────────────
  merchantInfo(merchantId: string): { name: string; npcName: string; gold: number; modifiers: string[] };
  merchantOffers(merchantId: string): TradeOfferUI[];
  sellableItems(merchantId: string): TradeSellableUI[];
  buy(merchantId: string, itemId: string, qty: number): ActionResult;
  sell(merchantId: string, itemId: string, qty: number): ActionResult;
  closeTrade(): void;

  // ── Dialog ──────────────────────────────────────────────
  chooseDialogOption(index: number): void;
  endDialog(): void;

  // ── Behälter ────────────────────────────────────────────
  containerContents(chestId: string): ItemStack[];
  takeFromContainer(chestId: string, itemId: string, qty: number): ActionResult;
  takeAllFromContainer(chestId: string): ActionResult;
  closeContainer(): void;

  // ── Dokumente ───────────────────────────────────────────
  closeDocument(): void;

  // ── Tagebuch / Karte ────────────────────────────────────
  quests(): QuestUI[];
  people(): PersonUI[];
  trackedQuest(): string | null;
  setTrackedQuest(id: string | null): void;
  mapInfo(): MapInfo;
  /** Standbild der Spielfigur (ganze Figur bzw. Brustbild); der Canvas wird bei Änderungen an Ort und Stelle neu gefüllt */
  heroPortrait(kind: 'body' | 'bust'): HTMLCanvasElement | null;
  /** Gesicht eines Volks für die Völkerwahl; das Canvas füllt sich kurz nach dem Öffnen von selbst */
  racePortrait?(race: RaceId): HTMLCanvasElement | null;

  // ── Sonstiges ───────────────────────────────────────────
  playSound(id: SfxId): void;
  /** Wird aufgerufen, wenn ein Panel geöffnet/geschlossen wurde (Spiel pausiert/setzt fort, Tasten freigeben) */
  onModalChanged(open: boolean): void;
  /**
   * Leistungstest aus dem Hauptmenü (Wegwerf-Spielstand, feste 1080p-Zeichenfläche). Liefert eine kurze
   * Zusammenfassung und den vollständigen Bericht als Text (zum Kopieren). Optional – fehlt in Werkzeugen.
   */
  runBenchmarkReport?(): Promise<{ summary: string; text: string }>;
}

export type PanelId = 'inventory' | 'character' | 'journal' | 'map' | 'settings' | 'saves' | 'help' | 'pause' | 'levelup' | 'setup';

export interface UIController {
  mount(root: HTMLElement, api: UIGameApi): void;
  // Lade-/Menüphasen
  showLoading(progress: number, text: string): void;
  hideLoading(): void;
  showMainMenu(): void;
  hideMainMenu(): void;
  showCreator(): void;
  /** HUD einblenden (im Spiel) bzw. alles ausblenden (zurück ins Menü) */
  enterGame(): void;
  leaveGame(): void;
  // Modale Fenster
  /** true, solange irgendein Fenster/Menü Eingaben übernimmt (Spielsteuerung dann gesperrt) */
  isBlockingInput(): boolean;
  openDialog(view: DialogViewUI): void;
  updateDialog(view: DialogViewUI): void;
  closeDialog(): void;
  openTrade(merchantId: string): void;
  openContainer(chestId: string, title: string): void;
  openDocument(title: string, text: string, kind: 'sign' | 'board' | 'book' | 'tablet' | 'letter'): void;
  openPanel(panel: PanelId): void;
  togglePanel(panel: PanelId): void;
  closeAll(): void;
  /** Bestätigungsdialog; liefert Index des gewählten Knopfes */
  confirm(title: string, text: string, buttons: string[]): Promise<number>;
  // Laufende Anzeigen
  setPrompt(p: PromptInfo | null): void;
  notify(text: string, kind?: NotifyKind): void;
  questEvent(e: QuestEvent): void;
  updateHud(h: HudData): void;
  /** Zustand hat sich geändert → offene Panels neu zeichnen */
  refresh(): void;
  /** Bildschirm abdunkeln/aufhellen */
  fade(toBlack: boolean, ms?: number): Promise<void>;
  /** Großer Hinweistext in der Bildmitte (z. B. Ortsentdeckung „Mondlichtung“) */
  banner(title: string, sub?: string): void;
  /** Schwebender Text an einer Bildschirmposition (Schaden, Heilung, „Verfehlt“, EP) */
  floatText(text: string, kind: 'damage' | 'heal' | 'info' | 'xp', screen: { x: number; y: number }): void;
  /**
   * Globale Tastatureingabe. Liefert true, wenn die UI die Taste verbraucht hat.
   * Belegung: I Inventar, C Heldenbogen, J Tagebuch, M Karte, L Stufenaufstieg, Esc Pause/Schließen,
   * F1/H Hilfe, 1–9 Dialogoptionen, E/Leertaste/Enter im Dialog = erste/aktive Option weiter.
   * Fähigkeiten 1–4 und Gegenstände 5–8 behandelt das Spiel (nicht die UI), X Schleichen ebenfalls.
   */
  handleKey(e: KeyboardEvent): boolean;
}
