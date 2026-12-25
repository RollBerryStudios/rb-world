import { Game } from '../src/game';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import type { UIController, UIGameApi } from '../src/ui/api';

/** Minimale Stub-Oberfläche für Engine-Tests ohne die echte UI */
class StubUI implements UIController {
  api!: UIGameApi;
  root!: HTMLElement;
  hud!: HTMLElement;
  prompt!: HTMLElement;
  log!: HTMLElement;
  fadeEl!: HTMLElement;
  lines: string[] = [];
  blocking = false;
  mount(root: HTMLElement, api: UIGameApi) {
    this.api = api;
    this.root = root;
    root.innerHTML = '<div id="stub-hud"></div><div id="stub-prompt"></div><div id="stub-log"></div><div id="stub-fade"></div>';
    this.hud = root.querySelector('#stub-hud')!;
    this.prompt = root.querySelector('#stub-prompt')!;
    this.log = root.querySelector('#stub-log')!;
    this.fadeEl = root.querySelector('#stub-fade')!;
  }
  private push(s: string) {
    this.lines.push(s);
    this.lines = this.lines.slice(-12);
    this.log.textContent = this.lines.join('\n');
    (window as any).__log = ((window as any).__log ?? []).concat(s);
  }
  showLoading(p: number, t: string) { this.hud.textContent = `Laden ${(p * 100) | 0}% ${t}`; }
  hideLoading() {}
  showMainMenu() {
    const q = new URLSearchParams(location.search);
    if (q.get('menu') === '1') return;
    const race = (q.get('race') ?? 'human') as RaceId;
    void this.api.startNewGame({ name: 'Testheld', appearance: defaultAppearance(race, (q.get('sex') as 'm' | 'f') ?? 'm'), outfitId: q.get('outfit') ?? 'traveler' });
  }
  hideMainMenu() {}
  showCreator() {}
  enterGame() {}
  leaveGame() {}
  isBlockingInput() { return this.blocking; }
  openDialog(v: any) { this.push(`DIALOG ${v.npcName}: ${v.text}\n  ${v.options.map((o: any) => `[${o.index}${o.enabled ? '' : 'x'}] ${o.text}`).join(' | ')}`); (window as any).__dialog = v; }
  updateDialog(v: any) { this.openDialog(v); }
  closeDialog() { this.push('DIALOG ENDE'); (window as any).__dialog = null; }
  openTrade(m: string) { this.push(`HANDEL ${m}`); (window as any).__trade = m; }
  openContainer(id: string, t: string) { this.push(`TRUHE ${t}: ${JSON.stringify(this.api.containerContents(id))}`); }
  openDocument(t: string, text: string) { this.push(`DOKUMENT ${t}: ${text.slice(0, 60)}…`); }
  openPanel() {}
  togglePanel() {}
  closeAll() {}
  async confirm() { return 0; }
  setPrompt(p: any) { this.prompt.textContent = p ? `[${p.key}] ${p.text}${p.enabled ? '' : ` (${p.hint ?? ''})`}${p.sub ? ` – ${p.sub}` : ''}` : ''; (window as any).__prompt = p; }
  notify(t: string, k?: string) { this.push(`(${k ?? 'info'}) ${t}`); }
  questEvent(e: any) { this.push(`QUEST ${e.type}: ${e.title} – ${e.text}`); }
  updateHud(h: any) {
    this.hud.textContent = `LP ${h.hp.toFixed(0)}/${h.maxHp}  Ausd ${h.stamina.toFixed(0)}/${h.maxStamina}  Gold ${h.gold}\nTag ${h.day} ${Math.floor(h.minute / 60)}:${String(Math.floor(h.minute % 60)).padStart(2, '0')}  ${h.place}${h.fps ? `  fps ${h.fps}` : ''}\n${h.tracked ? h.tracked.title + ': ' + h.tracked.objectives.map((o: any) => (o.done ? '✓' : '·') + o.text).join(' ') : ''}`;
  }
  refresh() {}
  async fade(b: boolean, ms = 300) { this.fadeEl.style.opacity = b ? '1' : '0'; await new Promise((r) => setTimeout(r, ms)); }
  banner(t: string, s?: string) { this.push(`BANNER ${t} – ${s ?? ''}`); }
  handleKey() { return false; }
}

const ui = new StubUI();
const game = new Game(document.getElementById('game-canvas') as HTMLCanvasElement, document.getElementById('ui-root') as HTMLElement, ui);
(window as any).__stub = ui;
game.start().catch((e) => { console.error(e); (window as any).__fatal = String(e?.stack ?? e); });
