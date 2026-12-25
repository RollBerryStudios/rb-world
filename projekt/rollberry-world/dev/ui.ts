/**
 * Prüfstand für die Bedienoberfläche ohne 3D-Engine.
 * Erreichbar unter /dev/ui.html?screen=loading|menu|creator|hud|inventory|character|journal|map|trade|dialog|container|document|settings|saves|help|pause|levelup|setup
 *   creator: &tab=origin|body|look|traits|outfit|class|background|talent|summary (&race=human|…)
 *   hud: &noticed=1 &danger=0..1 &sneak=1 &fx=1 (laufende Wirkungen) &cool=1 (Abklingzeiten) &floats=1 &banner=1 &toast=0
 *   character: &tab=hero|gear|origin &ready=1 (Stufenaufstieg bereit)   setup: &race=human (mit Bonustalent)   levelup: &from=2 (neue Fähigkeit)
 * Die Mock-API benutzt die echten, reinen Spielsysteme (Inventar, Handel, Quests, Speichern, Heldenregeln);
 * Laufzeitteile (Abklingzeiten, Wirkungen, Gefahr) sind Attrappen.
 * Demo-Figur: Pippa Distelfinger, Halbling-Schurkin Stufe 3 (Hintergrund Krimineller).
 */
import { ITEM_ABILITY_MAP, isAbilityId, isItemAbilityId } from '../src/data/hero';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANT_MAP } from '../src/data/merchants';
import { NPCS, NPC_MAP } from '../src/data/npcs';
import { QUEST_MAP } from '../src/data/quests';
import { RACE_MAP, defaultAppearance } from '../src/data/races';
import type { Appearance, EquipSlot, EquipmentMap, RaceId } from '../src/data/types';
import { START_REGION } from '../src/data/world';
import type { SfxId } from '../src/engine/audio';
import {
  abilityStats,
  applyLevelUp,
  applySetup,
  classNameOf,
  heroPreview,
  heroSheet,
  itemAbilitySlots,
  levelUpPreview,
  levelUpReady,
  maxHpOf,
  protectionOf,
  startEquipment,
  unlockedAbilities,
  validateHero,
  xpBounds,
} from '../src/rules/hero';
import { isFlagSet, setFlag } from '../src/systems/conditions';
import {
  addItem,
  canDropOrSell,
  chestContents,
  dropItem,
  equipItem,
  isOverloaded,
  removeItem,
  takeAllFromChest,
  takeFromChest,
  unequipSlot,
  useItem,
  usedSlots,
} from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { completeQuest, objectiveProgress, startQuest, type QuestEvent } from '../src/systems/quests';
import { MemoryStorage, SaveStore, deserializeSave, serializeSave, type SlotId } from '../src/systems/save';
import type { ActionResult, GameState } from '../src/systems/state';
import { capacityOf, computeStats } from '../src/systems/stats';
import { buy, effectiveMarkup, merchantOffers, sell, sellableItems } from '../src/systems/trade';
import type { AbilitySlotUI, DialogViewUI, HudData, LevelUpChoice, MapInfo, NewCharacterHero, PersonUI, QuestUI, Settings, UIController, UIGameApi } from '../src/ui/api';
import { createUI } from '../src/ui/index';

const params = new URLSearchParams(location.search);
const screen = params.get('screen') ?? 'menu';
const useLocal = params.get('storage') === 'local';

const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  musicVolume: 0.6,
  ambientVolume: 0.7,
  effectsVolume: 0.85,
  quality: 'medium',
  renderScale: 1,
  fov: 70,
  mouseSensitivity: 1,
  invertY: false,
  showCompass: true,
  showFps: false,
  difficulty: 'normal',
  adaptiveResolution: true,
  cinematicDialog: true,
  textSpeed: 'normal',
};

// ───────────────────────────── Hintergrund (Ersatz für die 3D-Szene) ─────────────────────────────

function paintBackground(): void {
  const c = document.getElementById('game-canvas') as HTMLCanvasElement;
  const w = (c.width = window.innerWidth);
  const hh = (c.height = window.innerHeight);
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, hh);
  sky.addColorStop(0, '#5b7fa8');
  sky.addColorStop(0.45, '#c9b48e');
  sky.addColorStop(0.62, '#e8b878');
  sky.addColorStop(1, '#3a4a28');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hh);
  const sun = g.createRadialGradient(w * 0.72, hh * 0.42, 0, w * 0.72, hh * 0.42, hh * 0.35);
  sun.addColorStop(0, 'rgba(255,240,200,0.95)');
  sun.addColorStop(0.15, 'rgba(255,220,150,0.6)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, w, hh);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hills = (base: number, amp: number, color: string, freq: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, hh);
    for (let x = 0; x <= w; x += 8) {
      const y = base + Math.sin(x * freq + base) * amp + Math.sin(x * freq * 2.7 + 1.3) * amp * 0.35;
      g.lineTo(x, y);
    }
    g.lineTo(w, hh);
    g.fill();
  };
  hills(hh * 0.55, hh * 0.05, '#6a7a8a', 0.004);
  hills(hh * 0.62, hh * 0.04, '#55683e', 0.006);
  hills(hh * 0.7, hh * 0.03, '#46592f', 0.009);
  // Häuser
  for (let i = 0; i < 9; i++) {
    const x = w * (0.42 + i * 0.06) + rnd() * 20;
    const y = hh * 0.7 + rnd() * 20;
    const bw = 50 + rnd() * 40;
    const bh = 34 + rnd() * 26;
    g.fillStyle = '#d8c8a8';
    g.fillRect(x, y - bh, bw, bh);
    g.strokeStyle = '#5a3a22';
    g.lineWidth = 3;
    g.strokeRect(x, y - bh, bw, bh);
    g.beginPath();
    g.moveTo(x, y - bh);
    g.lineTo(x + bw / 2, y - bh - 26 - rnd() * 10);
    g.lineTo(x + bw, y - bh);
    g.lineTo(x + bw / 2, y - bh);
    g.lineTo(x - 6, y - bh + 2);
    g.closePath();
    g.fillStyle = i % 2 ? '#8a3a28' : '#6a5a4a';
    g.beginPath();
    g.moveTo(x - 6, y - bh + 2);
    g.lineTo(x + bw / 2, y - bh - 28);
    g.lineTo(x + bw + 6, y - bh + 2);
    g.fill();
    g.fillStyle = 'rgba(255,200,100,0.8)';
    g.fillRect(x + bw * 0.3, y - bh * 0.6, 8, 10);
  }
  // Bäume
  for (let i = 0; i < 40; i++) {
    const x = rnd() * w;
    const y = hh * (0.7 + rnd() * 0.3);
    const r = 18 + rnd() * 26;
    g.fillStyle = '#3a2a1a';
    g.fillRect(x - 3, y - r * 0.4, 6, r * 0.9);
    g.fillStyle = ['#2f4a22', '#3c5a2a', '#4a6a30'][i % 3];
    g.beginPath();
    g.arc(x, y - r * 0.8, r, 0, Math.PI * 2);
    g.fill();
  }
  const fg = g.createLinearGradient(0, hh * 0.8, 0, hh);
  fg.addColorStop(0, 'rgba(40,52,24,0)');
  fg.addColorStop(1, 'rgba(30,38,18,0.9)');
  g.fillStyle = fg;
  g.fillRect(0, 0, w, hh);
}

// ───────────────────────────── Kartenbild ─────────────────────────────

const EXTENT = 340;

function makeMapImage(): HTMLCanvasElement {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const s = size / EXTENT;
  const tx = (x: number) => (x + EXTENT / 2) * s;
  const t = START_REGION.terrain;
  g.fillStyle = '#b8b07a';
  g.fillRect(0, 0, size, size);
  // Flecken
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(${90 + Math.random() * 40}, ${110 + Math.random() * 40}, 60, 0.08)`;
    g.beginPath();
    g.arc(Math.random() * size, Math.random() * size, 10 + Math.random() * 40, 0, Math.PI * 2);
    g.fill();
  }
  for (const f of t.fields) {
    g.fillStyle = f.crop === 'wheat' ? '#d8c070' : f.crop === 'pasture' ? '#a8b870' : '#a89060';
    g.beginPath();
    f.polygon.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tx(z)) : g.moveTo(tx(x), tx(z))));
    g.closePath();
    g.fill();
  }
  for (const f of t.forests) {
    g.fillStyle = 'rgba(58, 90, 44, 0.85)';
    g.beginPath();
    f.polygon.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tx(z)) : g.moveTo(tx(x), tx(z))));
    g.closePath();
    g.fill();
    for (let i = 0; i < 160; i++) {
      const p = f.polygon[Math.floor(Math.random() * f.polygon.length)];
      const q = f.polygon[Math.floor(Math.random() * f.polygon.length)];
      const k = Math.random();
      g.fillStyle = 'rgba(40, 70, 30, 0.6)';
      g.beginPath();
      g.arc(tx(p[0] + (q[0] - p[0]) * k), tx(p[1] + (q[1] - p[1]) * k), 6 + Math.random() * 6, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#5a8ab0';
  g.lineWidth = t.river.width * s;
  g.beginPath();
  t.river.points.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tx(z)) : g.moveTo(tx(x), tx(z))));
  g.stroke();
  for (const r of t.roads) {
    g.strokeStyle = r.kind === 'road' ? '#c8a878' : '#b89a6a';
    g.lineWidth = r.width * s;
    g.beginPath();
    r.points.forEach(([x, z], i) => (i ? g.lineTo(tx(x), tx(z)) : g.moveTo(tx(x), tx(z))));
    g.stroke();
  }
  for (const p of t.plazas) {
    g.fillStyle = '#c8b088';
    g.beginPath();
    g.arc(tx(p.pos[0]), tx(p.pos[1]), p.radius * s, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

// ───────────────────────────── Demo-Zustand ─────────────────────────────

const DEMO_HERO: NewCharacterHero = { classId: 'rogue', background: 'criminal' };

function makeDemoState(): GameState {
  const appearance: Appearance = { ...defaultAppearance('halfling', 'f'), hairStyle: 'curly', hairColor: '#7a4a22' };
  const st = createNewGame({ name: 'Pippa Distelfinger', appearance, outfitId: 'traveler', hero: DEMO_HERO });
  const cap = capacityOf(st);
  const give = (id: string, qty = 1) => ITEM_MAP[id] && addItem(st.inventory, id, qty, cap, { force: true });
  // Schurkin Stufe 3: zwei Stufenaufstiege (Geschick, Magie)
  Object.assign(st.character.hero, { level: 3, xp: 780, statUps: { geschick: 1, magie: 1 } });
  give('potion_heal', 2);
  give('holy_water', 2);
  give('smoke_ball', 1);
  give('herb_moonwort', 3);
  give('river_pearl', 2);
  give('apple', 4);
  give('lantern');
  give('torch');
  give('hat_feather');
  give('letter_elder');
  st.inventory.gold = 85;
  st.player.hp = maxHpOf(st) - 7;
  st.playTime = 2 * 3600 + 17 * 60;
  st.world.day = 3;
  st.world.minute = 14 * 60 + 25;
  for (const id of ['berthold', 'rosa', 'oswin', 'thorgrim', 'mirella', 'elinor', 'aldric', 'ida', 'vex']) setFlag(st, `met.${id}`, true);
  for (const id of ['loc.village', 'loc.market', 'loc.bridge', 'loc.mill', 'loc.forest', 'loc.fields']) setFlag(st, id, true);
  setFlag(st, 'tavern.regular', true);
  startQuest(st, 'q_moonwort');
  startQuest(st, 'q_ruin');
  startQuest(st, 'q_letter');
  completeQuest(st, 'q_letter', 'default');
  startQuest(st, 'q_mead');
  return st;
}

// ───────────────────────────── Mock-API ─────────────────────────────

class MockGameApi implements UIGameApi {
  state: GameState | null = null;
  ui!: UIController;
  version = '2.24.0 (Prüfstand)';
  settings: Settings = { ...DEFAULT_SETTINGS };
  store = new SaveStore(useLocal ? window.localStorage : new MemoryStorage(), 'eichenfurt-dev.');
  tracked: string | null = 'q_moonwort';
  modalLog: boolean[] = [];
  sounds: string[] = [];
  calls: string[] = [];
  heading = 0;
  dialogStep = 0;
  sneaking = params.get('sneak') === '1';
  noticed = params.get('noticed') === '1';
  danger = Number(params.get('danger') ?? (params.get('noticed') === '1' ? '0.6' : '0')) || 0;
  /** Attrappe der Laufzeit: Abklingzeiten und Wirkungen (Sekunden, performance.now()-Basis) */
  cooldowns = new Map<string, { until: number; total: number }>();
  effects = new Map<string, { until: number; total: number; label: string }>();
  private mapImage: HTMLCanvasElement | null = null;
  private dropN = 0;
  private lastPreviewRace: RaceId = 'human';

  preview = {
    setCharacter: (a: Appearance, eq: EquipmentMap) => {
      this.lastPreviewRace = a.race;
      this.calls.push(`preview.setCharacter:${a.race}:${a.bodyType}:${Object.values(eq).join(',')}`);
    },
    rotateBy: (r: number) => this.calls.push(`preview.rotateBy:${r.toFixed(3)}`),
    zoomBy: (d: number) => this.calls.push(`preview.zoomBy:${d.toFixed(3)}`),
    focus: (t: 'body' | 'face') => this.calls.push(`preview.focus:${t}`),
    setAnimation: (a: string) => this.calls.push(`preview.setAnimation:${a}`),
  };

  getState(): GameState | null {
    return this.state;
  }
  getStats() {
    return this.state ? computeStats(this.state) : null;
  }
  getCapacity() {
    return this.state ? { used: usedSlots(this.state.inventory), capacity: capacityOf(this.state) } : null;
  }

  hasContinue(): boolean {
    return this.store.latest() !== null;
  }
  async continueGame(): Promise<ActionResult> {
    const slot = this.store.latest();
    if (!slot) return { ok: false, reason: 'Es gibt keinen Spielstand zum Fortsetzen.' };
    return this.loadFrom(slot);
  }
  async startNewGame(opts: { name: string; appearance: Appearance; outfitId: string; hero: NewCharacterHero }): Promise<ActionResult> {
    this.calls.push(`startNewGame:${opts.name}:${opts.appearance.race}:${opts.outfitId}:${JSON.stringify(opts.hero)}`);
    const chk = validateHero(opts.hero, opts.appearance.race);
    if (!chk.ok) return chk;
    await new Promise((r) => setTimeout(r, 150));
    this.state = createNewGame(opts);
    this.enter();
    this.ui.banner('Eichenfurt', 'Ein Dorf am Silberlauf');
    return { ok: true };
  }
  private enter(): void {
    this.ui.hideMainMenu();
    this.ui.enterGame();
    this.pushHud();
  }
  listSaves() {
    return this.store.slots();
  }
  saveTo(slot: SlotId): ActionResult {
    if (!this.state) return { ok: false, reason: 'Kein Spiel geladen.' };
    return this.store.save(slot, this.state);
  }
  async loadFrom(slot: SlotId): Promise<ActionResult> {
    const r = this.store.load(slot);
    if (!r.ok) return { ok: false, reason: r.error };
    this.state = r.state;
    this.enter();
    this.ui.notify('Spielstand geladen.', 'save');
    if (this.state.character.hero.needsSetup) this.ui.openPanel('setup');
    return { ok: true, message: 'Spielstand geladen.' };
  }
  deleteSave(slot: SlotId): void {
    this.store.remove(slot);
  }
  exportSave() {
    if (!this.state) return null;
    const content = serializeSave(this.state);
    (window as unknown as { __lastExport: string }).__lastExport = content;
    return { filename: `rollberry-${this.state.character.name.replace(/\s+/g, '_')}-tag${this.state.world.day}.json`, content };
  }
  async importSave(text: string): Promise<ActionResult> {
    const r = deserializeSave(text);
    if (!r.ok) return { ok: false, reason: r.error };
    this.state = r.state;
    this.enter();
    this.ui.notify('Spielstand importiert.', 'save');
    return { ok: true, message: 'Spielstand importiert.' };
  }
  quitToMenu(): void {
    this.calls.push('quitToMenu');
    this.state = null;
    this.ui.leaveGame();
    this.ui.showMainMenu();
  }
  isInGame(): boolean {
    return !!this.state;
  }

  getSettings(): Settings {
    return { ...this.settings };
  }
  updateSettings(p: Partial<Settings>): void {
    this.settings = { ...this.settings, ...p };
    this.calls.push(`updateSettings:${JSON.stringify(p)}`);
  }
  resetSettings(): void {
    this.settings = { ...DEFAULT_SETTINGS };
  }

  enterCreator(): void {
    this.calls.push('enterCreator');
  }
  leaveCreator(): void {
    this.calls.push('leaveCreator');
  }

  // ── Held ──
  validateHero(hero: NewCharacterHero, race: Appearance['race']): ActionResult {
    this.calls.push('validateHero');
    return validateHero(hero, race ?? this.lastPreviewRace);
  }
  heroPreview(hero: NewCharacterHero, appearance: Appearance, outfitId: string) {
    return heroPreview(hero, appearance, outfitId);
  }
  heroSheet() {
    return this.state ? heroSheet(this.state) : null;
  }
  completeSetup(hero: NewCharacterHero): ActionResult {
    const st = this.need();
    const cap = capacityOf(st);
    const r = applySetup(st, hero, (items) => {
      for (const it of items) addItem(st.inventory, it.id, it.qty, cap, { force: true });
    });
    this.pushHud();
    return r;
  }
  levelUpPreview() {
    return this.state ? levelUpPreview(this.state) : null;
  }
  levelUp(choice: LevelUpChoice): ActionResult {
    if (this.noticed) return { ok: false, reason: 'Nicht jetzt – du wirst verfolgt! Bring dich erst in Sicherheit.' };
    const r = applyLevelUp(this.need(), choice);
    this.pushHud();
    return r;
  }
  /** Attrappe der Fähigkeiten (Laufzeit A): Abklingzeit, Wirkung, Gegenstand verbrauchen */
  useAbility(id: string): ActionResult {
    const st = this.need();
    this.calls.push(`useAbility:${id}`);
    const now = performance.now() / 1000;
    const cd = this.cooldowns.get(id);
    if (cd && cd.until > now) return { ok: false, reason: `Noch nicht wieder bereit (${Math.ceil(cd.until - now)} s).` };
    if (isItemAbilityId(id) && !isAbilityId(id)) {
      const ia = ITEM_ABILITY_MAP[id];
      if (!removeItem(st.inventory, ia.item, 1)) return { ok: false, reason: `Du hast kein ${ia.name} mehr.` };
      const stats = abilityStats(st, id);
      if (stats?.duration) this.effects.set(id, { until: now + stats.duration, total: stats.duration, label: ia.name });
      this.cooldowns.set(id, { until: now + 1.5, total: 1.5 });
      this.pushHud();
      return { ok: true, message: `Du setzt ${ia.name} ein.` };
    }
    if (!isAbilityId(id) || !unlockedAbilities(st).includes(id)) return { ok: false, reason: 'Diese Fähigkeit beherrschst du noch nicht.' };
    const stats = abilityStats(st, id);
    if (!stats) return { ok: false, reason: 'Unbekannte Fähigkeit.' };
    this.cooldowns.set(id, { until: now + stats.cooldown, total: stats.cooldown });
    if (stats.duration) this.effects.set(id, { until: now + stats.duration, total: stats.duration, label: stats.name });
    if (stats.heal) {
      const before = st.player.hp;
      st.player.hp = Math.min(maxHpOf(st), st.player.hp + stats.heal);
      this.ui.floatText(`+${Math.round(st.player.hp - before)}`, 'heal', { x: window.innerWidth / 2, y: window.innerHeight * 0.5 });
    }
    this.pushHud();
    return { ok: true };
  }

  private need(): GameState {
    if (!this.state) throw new Error('Kein Spiel');
    return this.state;
  }
  equip(id: string): ActionResult {
    return this.after(equipItem(this.need(), id));
  }
  unequip(slot: EquipSlot): ActionResult {
    return this.after(unequipSlot(this.need(), slot));
  }
  useItem(id: string): ActionResult {
    const r = useItem(this.need(), id);
    return this.after(r.ok ? { ok: true, message: r.message } : r);
  }
  dropItem(id: string, qty: number): ActionResult {
    const st = this.need();
    return this.after(dropItem(st, id, qty, { area: st.player.areaId, x: st.player.x, y: 0, z: st.player.z }, `drop-${++this.dropN}`));
  }
  canDropOrSell(id: string): ActionResult {
    return canDropOrSell(this.need(), id);
  }
  private after(r: ActionResult): ActionResult {
    this.pushHud();
    return r;
  }

  merchantInfo(id: string) {
    const st = this.need();
    const def = MERCHANT_MAP[id];
    const mods = (def?.flagModifiers ?? []).filter((m) => isFlagSet(st, m.flag)).map((m) => m.label);
    const markup = effectiveMarkup(st, id);
    if (def && Math.abs(markup - def.sellMarkup) > 1e-6) mods.push(`Aufschlag ${Math.round((markup - 1) * 100)} %`);
    return { name: def?.name ?? id, npcName: NPC_MAP[def?.npc ?? '']?.name ?? '', gold: st.merchants[id]?.gold ?? def?.gold ?? 0, modifiers: mods };
  }
  merchantOffers(id: string) {
    return merchantOffers(this.need(), id);
  }
  sellableItems(id: string) {
    return sellableItems(this.need(), id);
  }
  buy(m: string, item: string, qty: number): ActionResult {
    return this.after(buy(this.need(), m, item, qty));
  }
  sell(m: string, item: string, qty: number): ActionResult {
    return this.after(sell(this.need(), m, item, qty));
  }
  closeTrade(): void {
    this.calls.push('closeTrade');
  }

  dialogView(): DialogViewUI {
    const gold = this.state?.inventory.gold ?? 0;
    if (this.dialogStep === 1) {
      return {
        npcId: 'berthold',
        npcName: 'Berthold Krugmann',
        npcTitle: 'Wirt des Goldenen Krugs',
        text: 'Neues? Nun, drüben an der Alten Warte sollen nachts Lichter tanzen. Aldric tut so, als wäre nichts – aber seit drei Nächten schläft er schlecht, sagt seine Magd.\n\nUnd mein Met geht zur Neige. Ida vom Hof Grünwiese hätte noch ein Fass, aber ihr Karren ist kaputt.',
        options: [
          { index: 0, text: 'Ich kümmere mich um den Met.', enabled: true },
          { index: 1, text: 'Erzähl mir mehr über die Lichter.', enabled: true },
          { index: 9, text: 'Danke. Bis später.', enabled: true },
        ],
      };
    }
    return {
      npcId: 'berthold',
      npcName: 'Berthold Krugmann',
      npcTitle: 'Wirt des Goldenen Krugs',
      text: `Willkommen im Goldenen Krug, ${this.state?.character.name ?? 'Fremder'}! Setz dich, wärm dich auf. Was darf’s sein – ein Krug Dunkles, ein Zimmer für die Nacht oder nur ein wenig Dorfklatsch?`,
      options: [
        { index: 0, text: 'Was gibt es Neues im Dorf?', enabled: true },
        { index: 1, text: 'Ich möchte ein Zimmer für die Nacht (10 Gold).', enabled: gold >= 10, reason: gold >= 10 ? undefined : 'Nicht genug Gold' },
        { index: 2, text: 'Zeig mir, was du anzubieten hast.', enabled: true },
        { index: 5, text: 'Für eine Stammkundin geht doch sicher etwas am Zimmerpreis?', enabled: false, reason: 'Benötigt Talent: Überreden', tag: { label: 'Überreden', kind: 'talent' } },
        { index: 6, text: 'Ihr verschweigt mir etwas über Vex.', enabled: true, tag: { label: 'Täuschen', kind: 'talent' } },
        { index: 7, text: 'Ich kenne Leute wie Vex. Erzähl mir, was er wirklich treibt.', enabled: true, tag: { label: 'Krimineller', kind: 'background' } },
        { index: 4, text: 'Euer Bier ist dünn wie Brunnenwasser!', enabled: false, reason: 'Nur Zwerge wagen das', tag: { label: 'Zwerg', kind: 'race' } },
        { index: 9, text: 'Leb wohl.', enabled: true },
      ],
    };
  }
  chooseDialogOption(index: number): void {
    this.calls.push(`chooseDialogOption:${index}`);
    if (index === 9) {
      this.ui.closeDialog();
      this.dialogStep = 0;
      return;
    }
    if (this.dialogStep === 0 && index === 0) {
      this.dialogStep = 1;
      this.ui.updateDialog(this.dialogView());
      return;
    }
    if (this.dialogStep === 0 && (index === 6 || index === 7)) {
      this.ui.floatText('+15 EP', 'xp', { x: window.innerWidth / 2, y: window.innerHeight * 0.42 });
      this.ui.updateDialog({ ...this.dialogView(), text: 'Berthold weicht deinem Blick aus. „Na schön … Vex kauft alles, was glänzt – und fragt nie, woher es stammt.“' });
      return;
    }
    if (this.dialogStep === 0 && index === 2) {
      this.ui.closeDialog();
      this.ui.openTrade('merchant.tavern');
      return;
    }
    if (this.dialogStep === 1 && index === 0) {
      this.ui.questEvent({ type: 'updated', quest: 'q_mead', title: QUEST_MAP.q_mead.title, text: 'Berthold verlässt sich auf mich. Ida auf dem Hof Grünwiese braucht einen neuen Radbeschlag.' });
    }
    this.dialogStep = 0;
    this.ui.updateDialog(this.dialogView());
  }
  endDialog(): void {
    this.calls.push('endDialog');
    this.dialogStep = 0;
    this.ui.closeDialog();
  }

  containerContents(chestId: string) {
    return chestContents(this.need(), chestId);
  }
  takeFromContainer(chestId: string, itemId: string, qty: number): ActionResult {
    return this.after(takeFromChest(this.need(), chestId, itemId, qty));
  }
  takeAllFromContainer(chestId: string): ActionResult {
    return this.after(takeAllFromChest(this.need(), chestId));
  }
  closeContainer(): void {
    this.calls.push('closeContainer');
  }
  closeDocument(): void {
    this.calls.push('closeDocument');
  }

  quests(): QuestUI[] {
    const st = this.state;
    if (!st) return [];
    const out: QuestUI[] = [];
    for (const [id, qs] of Object.entries(st.quests)) {
      const def = QUEST_MAP[id];
      if (!def || qs.status === 'notStarted') continue;
      out.push({
        id,
        title: def.title,
        giver: NPC_MAP[def.giver]?.name ?? def.giver,
        summary: def.summary,
        status: qs.status,
        endingTitle: qs.ending ? def.endings[qs.ending]?.title : undefined,
        objectives: objectiveProgress(st, id),
        journal: qs.journal,
      });
    }
    return out;
  }
  people(): PersonUI[] {
    const st = this.state;
    if (!st) return [];
    return NPCS.filter((n) => isFlagSet(st, `met.${n.id}`)).map((n) => ({ id: n.id, name: n.name, title: n.title, raceName: RACE_MAP[n.appearance.race]?.name ?? n.appearance.race, bio: n.bio, relations: n.relations }));
  }
  trackedQuest(): string | null {
    return this.tracked;
  }
  setTrackedQuest(id: string | null): void {
    this.tracked = id;
    this.pushHud();
  }
  heroPortrait(): HTMLCanvasElement | null {
    return null;
  }

  mapInfo(): MapInfo {
    const st = this.state;
    if (!this.mapImage) this.mapImage = makeMapImage();
    const interior = params.get('interior') === '1';
    return {
      extent: EXTENT,
      image: this.mapImage,
      locations: START_REGION.locations.filter((l) => l.mapLabel).map((l) => ({ id: l.id, name: l.name, x: l.pos[0], z: l.pos[1], discovered: st ? isFlagSet(st, l.id) : false })),
      buildings: START_REGION.buildings.map((b) => ({ id: b.id, name: b.name, x: b.pos[0], z: b.pos[1], w: b.size[0], d: b.size[1], rot: b.rot, enterable: !!b.door.interior })),
      player: st ? { x: 4, z: 6, yaw: Math.PI * 0.75 } : null,
      interior: interior ? { name: 'Taverne „Zum Goldenen Krug“', x: -9, z: -22 } : null,
      questMarkers: [
        { x: 105, z: -75, label: 'Mondkraut sammeln' },
        { x: -104, z: 102, label: 'Mit Ida sprechen' },
      ],
    };
  }

  playSound(id: SfxId): void {
    this.sounds.push(id);
  }
  onModalChanged(open: boolean): void {
    this.modalLog.push(open);
  }

  /** Fähigkeitenleiste (Attrappe der Laufzeit: Abklingzeiten/Wirkungen aus den Maps) */
  abilitySlots(st: GameState): AbilitySlotUI[] {
    const now = performance.now() / 1000;
    const out: AbilitySlotUI[] = [];
    const sheet = heroSheet(st);
    for (const a of sheet.abilities) {
      if (!a.unlocked || !a.key) continue;
      const cd = this.cooldowns.get(a.id);
      const fx = this.effects.get(a.id);
      const remaining = cd ? Math.max(0, cd.until - now) : 0;
      const blocked = a.id === 'turn_undead' ? 'Keine Untoten in der Nähe.' : undefined;
      out.push({
        id: a.id,
        name: a.name,
        key: a.key,
        icon: a.id,
        kind: 'ability',
        cooldown: cd && remaining > 0 ? remaining / cd.total : 0,
        remaining,
        active: fx && fx.until > now ? (fx.until - now) / fx.total : 0,
        enabled: remaining <= 0 && !blocked,
        reason: remaining > 0 ? `Wieder bereit in ${Math.ceil(remaining)} s` : blocked,
        description: a.description,
      });
    }
    itemAbilitySlots(st).slice(0, 2).forEach((s, i) => {
      const cd = this.cooldowns.get(s.ability);
      const fx = this.effects.get(s.ability);
      const remaining = cd ? Math.max(0, cd.until - now) : 0;
      out.push({ id: s.ability, name: s.name, key: String(5 + i), icon: s.item, kind: 'item', cooldown: cd && remaining > 0 ? remaining / cd.total : 0, remaining, active: fx && fx.until > now ? (fx.until - now) / fx.total : 0, enabled: remaining <= 0, qty: s.qty, description: s.description });
    });
    return out;
  }

  hud(): HudData {
    const st = this.state!;
    const tracked = this.tracked ? this.quests().find((q) => q.id === this.tracked) : undefined;
    const now = performance.now() / 1000;
    const level = st.character.hero.level;
    const { prev, next } = xpBounds(level);
    const effects = [...this.effects.entries()].filter(([, e]) => e.until > now).map(([id, e]) => ({ id, label: e.label, remaining: e.until - now }));
    return {
      hp: st.player.hp,
      maxHp: maxHpOf(st),
      stamina: st.player.stamina * 0.42,
      maxStamina: computeStats(st).maxStamina,
      gold: st.inventory.gold,
      day: st.world.day,
      minute: st.world.minute,
      place: 'Marktplatz von Eichenfurt',
      cursed: st.player.cursed,
      overloaded: isOverloaded(st),
      exhausted: params.get('exhausted') === '1',
      heading: this.heading,
      pos: { x: 4, z: 6, yaw: this.heading },
      compass: [
        { yaw: Math.atan2(105 - 4, -75 - 6), label: 'Mondlichtung', kind: 'quest' },
        { yaw: Math.atan2(-9 - 4, -22 - 6), label: 'Taverne', kind: 'location' },
        { yaw: Math.atan2(-30, 10), label: 'Berthold', kind: 'npc' },
      ],
      tracked: tracked
        ? { title: tracked.title, objectives: tracked.objectives.map((o) => ({ text: o.text, done: o.done, progress: o.target !== undefined ? `${o.current ?? 0}/${o.target}` : undefined })) }
        : null,
      isInterior: false,
      fps: 58,
      level,
      xp: st.character.hero.xp,
      xpPrev: prev,
      xpNext: next,
      levelUpReady: levelUpReady(st),
      className: classNameOf(st),
      protection: protectionOf(st),
      sneaking: this.sneaking,
      noticed: this.noticed,
      danger: this.danger,
      abilities: this.abilitySlots(st),
      effects,
    };
  }

  pushHud(): void {
    if (this.state && this.ui) this.ui.updateHud(this.hud());
  }
}

// ───────────────────────────── Start ─────────────────────────────

paintBackground();
window.addEventListener('resize', paintBackground);

const api = new MockGameApi();
const ui = createUI();
api.ui = ui;
ui.mount(document.getElementById('ui-root') as HTMLElement, api);

window.addEventListener('keydown', (e) => {
  if (ui.handleKey(e)) {
    const t = e.target as HTMLElement;
    if (!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'))) {
      if (e.key === 'F1' || e.key === 'Escape' || e.key === 'F5' || e.key === 'F9') e.preventDefault();
    }
    (window as unknown as { __consumed: string[] }).__consumed.push(e.key);
    return;
  }
  (window as unknown as { __passed: string[] }).__passed.push(e.key);
  // Spielseitige Tasten (wie im Spiel): 1–6 Fähigkeiten/Gegenstände, X Schleichen
  if (!api.state) return;
  const slot = api.abilitySlots(api.state).find((s) => s.key === e.key);
  if (slot) {
    const r = api.useAbility(slot.id);
    if (!r.ok) ui.notify(r.reason, 'warning');
  } else if (e.key === 'x' || e.key === 'X') {
    api.sneaking = !api.sneaking;
    api.pushHud();
  }
});
Object.assign(window as unknown as Record<string, unknown>, { __ui: ui, __api: api, __consumed: [], __passed: [] });

// Laufende HUD-Aktualisierung (~10×/s) wie im Spiel
window.setInterval(() => {
  if (!api.state) return;
  if (params.get('spin') === '1') api.heading += 0.02;
  api.state.world.minute = (api.state.world.minute + 0.1) % 1440;
  api.pushHud();
}, 100);

function inGame(): void {
  api.state = makeDemoState();
  ui.enterGame();
  api.pushHud();
}

/** Laufende Abklingzeiten/Wirkungen für Bildschirmfotos vorbereiten */
function seedRuntime(): void {
  const now = performance.now() / 1000;
  if (params.get('cool') === '1') {
    api.cooldowns.set('distraction', { until: now + 21, total: 30 });
    api.cooldowns.set('smoke_ball', { until: now + 1.2, total: 1.5 });
  }
  if (params.get('fx') === '1') {
    api.cooldowns.set('shadow', { until: now + 31, total: 45 });
    api.effects.set('shadow', { until: now + 14, total: 25, label: 'Schatten' });
    api.effects.set('holy_water', { until: now + 2.5, total: 25, label: 'Weihwasser' });
  }
}

// Ein paar Spielstände für den Prüfstand
function seedSaves(): void {
  const st = makeDemoState();
  api.store.save('auto', st);
  const st2 = createNewGame({ name: 'Liriel Sternenblatt', appearance: defaultAppearance('high_elf', 'f'), outfitId: 'scholar', hero: { classId: 'wizard', background: 'sage' } });
  st2.world.day = 5;
  st2.playTime = 5 * 3600 + 3 * 60;
  api.store.save('slot1', st2);
  // beschädigter Spielstand
  const f = JSON.parse(serializeSave(st));
  f.data.inventory.gold = 99999; // Prüfsumme passt nicht mehr
  (api.store as unknown as { storage: { setItem(k: string, v: string): void } }).storage.setItem('eichenfurt-dev.save.slot3', JSON.stringify(f));
}

async function run(): Promise<void> {
  if (params.get('seed') !== '0') seedSaves();
  switch (screen) {
    case 'loading':
      ui.showLoading(0.62, 'Gebäude werden errichtet …');
      break;
    case 'menu':
      ui.showMainMenu();
      break;
    case 'creator': {
      ui.showMainMenu();
      api.enterCreator();
      ui.showCreator();
      const race = params.get('race');
      if (race) document.querySelectorAll<HTMLButtonElement>('.cr__race').forEach((b) => b.querySelector('.cr__race-name')?.textContent === RACE_MAP[race as RaceId]?.name && b.click());
      const tab = params.get('tab');
      if (tab) document.querySelector<HTMLButtonElement>(`.cr__tabs [data-tab="${tab}"]`)?.click();
      break;
    }
    case 'hud':
      inGame();
      seedRuntime();
      ui.setPrompt({ key: 'E', text: 'Mit Berthold Krugmann sprechen', sub: 'Wirt des Goldenen Krugs', enabled: true });
      ui.notify('Gekauft: 2× Brotlaib für 6 Gold.', 'gold');
      ui.notify('Mondkraut aufgehoben.', 'item');
      ui.notify('Ort entdeckt: Silberlaufbrücke', 'discover');
      if (params.get('toast') !== '0') {
        const ev: QuestEvent = { type: 'completed', quest: 'q_moonwort', title: QUEST_MAP.q_moonwort.title, text: QUEST_MAP.q_moonwort.endings.gold.journal, reward: QUEST_MAP.q_moonwort.endings.gold.reward };
        ui.questEvent(ev);
      }
      if (params.get('banner') === '1') ui.banner('Mondlichtung', 'Dämmerwald');
      if (params.get('floats') === '1') {
        window.setTimeout(() => {
          ui.floatText('−4', 'damage', { x: window.innerWidth * 0.5, y: window.innerHeight * 0.45 });
          ui.floatText('+12', 'heal', { x: window.innerWidth * 0.42, y: window.innerHeight * 0.5 });
          ui.floatText('+50 EP', 'xp', { x: window.innerWidth * 0.58, y: window.innerHeight * 0.4 });
          ui.floatText('Das Rudel zieht ab', 'info', { x: window.innerWidth * 0.5, y: window.innerHeight * 0.33 });
        }, 200);
      }
      break;
    case 'inventory':
    case 'journal':
    case 'map':
    case 'settings':
    case 'saves':
    case 'help':
    case 'pause':
      inGame();
      ui.openPanel(screen);
      break;
    case 'character':
      inGame();
      if (params.get('ready') === '1') api.state!.character.hero.xp = 1300;
      api.pushHud();
      ui.openPanel('character');
      if (params.get('tab')) document.querySelector<HTMLButtonElement>(`.csh__tabs [data-tab="${params.get('tab')}"]`)?.click();
      break;
    case 'levelup': {
      inGame();
      // &from=2 → Aufstieg auf Stufe 3 mit neuer Fähigkeit
      const from = Number(params.get('from') ?? '3');
      if (from === 2) Object.assign(api.state!.character.hero, { level: 2, xp: 700, statUps: { geschick: 1 } });
      else api.state!.character.hero.xp = 1300;
      api.pushHud();
      ui.openPanel('levelup');
      break;
    }
    case 'setup': {
      inGame();
      const race = (params.get('race') ?? 'halfling') as RaceId;
      const st = api.state!;
      st.character.appearance = { ...defaultAppearance(race, 'm') };
      st.character.hero = { classId: 'fighter', background: 'folk_hero', level: 2, xp: 300, statUps: {}, needsSetup: true };
      st.inventory.equipment = startEquipment('traveler', null);
      api.pushHud();
      ui.openPanel('setup');
      break;
    }
    case 'trade':
      inGame();
      ui.openTrade(params.get('merchant') ?? 'merchant.general');
      break;
    case 'dialog':
      inGame();
      ui.openDialog(api.dialogView());
      break;
    case 'container':
      inGame();
      ui.openContainer(params.get('chest') ?? 'chest.crypt_chest', 'Eisenbeschlagene Kiste');
      break;
    case 'document': {
      inGame();
      const kind = (params.get('kind') ?? 'board') as 'sign' | 'board' | 'book' | 'tablet' | 'letter';
      const texts: Record<string, [string, string]> = {
        board: ['Aushang am Marktplatz', 'Gesucht: Mondkraut!\n\nDie Kräuterkundige Mirella Tauglanz zahlt gutes Gold für frisches Mondkraut aus dem Dämmerwald. Es wächst im Schatten alter Bäume und leuchtet in klaren Nächten.\n\nAußerdem: Wer Lichter an der Alten Warte gesehen hat, melde sich beim Dorfvorsteher Aldric.'],
        book: ['Chronik von Eichenfurt', 'Im Jahre der langen Dürre zogen die ersten Siedler über den Silberlauf. An der seichten Stelle, wo eine mächtige Eiche ihre Wurzeln ins Wasser streckte, schlugen sie ihr Lager auf.\n\nSo erhielt das Dorf seinen Namen: Eichenfurt.'],
        letter: ['Versiegelter Brief', 'An Rhogar Flammenschild, Wache an der Silberlaufbrücke.\n\nDer Überbringer dieses Briefes steht unter meinem Schutz.\n\nAldric von Eichenfurt, Dorfvorsteher'],
        tablet: ['Inschrift der Alten Warte', 'Wer den Stern aus seinem Schlaf reißt, trägt seine Kälte.\n\nNur das Licht des Morgens löst, was die Nacht gebunden hat.'],
        sign: ['Wegweiser', '← Eichenfurt · 1 Meile\n\nDämmerwald →\n\nHof Grünwiese ↓'],
      };
      const [title, text] = texts[kind] ?? texts.board;
      ui.openDocument(title, text, kind);
      break;
    }
    default:
      ui.showMainMenu();
  }
  (window as unknown as { __ready: boolean }).__ready = true;
}

void run();
