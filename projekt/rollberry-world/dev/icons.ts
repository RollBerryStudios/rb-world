/**
 * Dev-Harness: zeigt alle Gegenstandssymbole und bietet Knöpfe zum Testen aller Klänge.
 * Erreichbar im Dev-Server unter /dev/icons.html
 */
import { ITEMS } from '../src/data/items';
import { ICON_SHAPES, goldCoinSvg, iconSvg } from '../src/ui/icons';
import { AudioEngine, MUSIC_MOODS, SFX_IDS, SURFACES, type AmbienceState, type MusicMood } from '../src/engine/audio';

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

// ── Symbole ──
$('items').innerHTML = ITEMS.map(
  (it) => `<div class="card" title="${esc(it.description)}"><div class="slot">${iconSvg(it.icon, 56)}</div><div class="name">${esc(it.name)}</div><div class="shape">${it.icon.shape}</div></div>`,
).join('');

const sample: Record<string, { color: string; accent?: string }> = {};
for (const it of ITEMS) if (!sample[it.icon.shape]) sample[it.icon.shape] = it.icon;
$('shapes').innerHTML = ICON_SHAPES.map((s) => {
  const spec = { shape: s, ...(sample[s] ?? { color: s === 'key' ? '#c8a040' : '#9a8a70', accent: '#5a3a22' }) };
  return `<span title="${s}">${iconSvg(spec, 40)}${iconSvg(spec, 48)}${iconSvg(spec, 64)}</span>`;
}).join('');

$('gold').innerHTML = `<span class="gold">${goldCoinSvg(22)} 1 234</span> <span class="gold">${goldCoinSvg(40)}</span>`;

// ── Audio ──
const audio = new AudioEngine();
(window as unknown as { __audio: AudioEngine }).__audio = audio;

let amb: AmbienceState = { interior: null, nightFactor: 0, river: 0, forest: 0, village: 0.6, fire: 0, forge: 0 };
const presets: Record<string, AmbienceState> = {
  'Dorf (Tag)': { interior: null, nightFactor: 0, river: 0.1, forest: 0.1, village: 0.8, fire: 0, forge: 0 },
  'Wald (Tag)': { interior: null, nightFactor: 0, river: 0, forest: 1, village: 0, fire: 0, forge: 0 },
  'Fluss': { interior: null, nightFactor: 0.2, river: 1, forest: 0.3, village: 0.1, fire: 0, forge: 0 },
  'Nacht/Wald': { interior: null, nightFactor: 1, river: 0.2, forest: 0.8, village: 0, fire: 0, forge: 0 },
  'Lagerfeuer': { interior: null, nightFactor: 0.8, river: 0, forest: 0.4, village: 0, fire: 1, forge: 0 },
  'Schmiede (außen)': { interior: null, nightFactor: 0, river: 0, forest: 0, village: 0.7, fire: 0.3, forge: 1 },
};
for (const k of ['tavern', 'shop', 'forge', 'herbs', 'temple', 'home', 'hall', 'crypt'] as const) {
  presets[`innen: ${k}`] = { interior: k, nightFactor: 0, river: 0, forest: 0, village: 0, fire: 0, forge: 0 };
}

const btn = (label: string, fn: () => void, cls = ''): string => {
  const id = `b${Math.random().toString(36).slice(2)}`;
  queueMicrotask(() => document.getElementById(id)?.addEventListener('click', fn));
  return `<button id="${id}" class="${cls}">${esc(label)}</button>`;
};

let curMood: MusicMood = 'none';
const render = (): void => {
  $('audio').innerHTML =
    `<div class="row">${btn('Audio starten (init)', () => { audio.init(); status(); })}` +
    `${btn('suspend', () => audio.suspend())}${btn('resume', () => audio.resume())}<span id="status"></span></div>` +
    `<div class="row"><label>Effekte:</label>${SFX_IDS.map((id) => btn(id, () => { audio.init(); audio.play(id); })).join('')}</div>` +
    `<div class="row"><label>Schritte:</label>${SURFACES.map((s) => btn(s, () => { audio.init(); steps(s, false); }) + btn(`${s} (laufen)`, () => { audio.init(); steps(s, true); })).join('')}</div>` +
    `<div class="row"><label>Stimme:</label>${[0.6, 0.9, 1.2, 1.5].map((p) => btn(`Stimme ${p}`, () => { audio.init(); audio.voice(p, 10); })).join('')}</div>` +
    `<div class="row"><label>Musik:</label>${MUSIC_MOODS.map((m) => btn(m, () => { audio.init(); curMood = m; audio.setMusic(m); render(); }, m === curMood ? 'on' : '')).join('')}</div>` +
    `<div class="row"><label>Ambiente:</label>${Object.keys(presets).map((k) => btn(k, () => { audio.init(); amb = presets[k]; audio.setAmbience(amb); render(); }, presets[k] === amb ? 'on' : '')).join('')}</div>` +
    `<div class="row"><label>Lautstärken:</label>${['master', 'music', 'ambient', 'effects'].map((k) => `<label>${k} <input type="range" min="0" max="1" step="0.05" value="0.8" data-vol="${k}"></label>`).join(' ')}</div>`;
  document.querySelectorAll<HTMLInputElement>('input[data-vol]').forEach((el) => el.addEventListener('input', setVols));
  status();
};
const setVols = (): void => {
  const v: Record<string, number> = {};
  document.querySelectorAll<HTMLInputElement>('input[data-vol]').forEach((el) => (v[el.dataset.vol as string] = Number(el.value)));
  audio.setVolumes({ master: v.master, music: v.music, ambient: v.ambient, effects: v.effects });
};
const status = (): void => {
  const el = document.getElementById('status');
  if (el) el.textContent = audio.ready ? 'Audio aktiv' : 'Audio noch nicht gestartet (Klick nötig)';
};
const steps = (s: (typeof SURFACES)[number], run: boolean): void => {
  for (let i = 0; i < 6; i++) setTimeout(() => audio.footstep(s, run), i * (run ? 300 : 480));
};
render();
audio.setAmbience(amb);

let last = performance.now();
const loop = (now: number): void => {
  audio.update((now - last) / 1000);
  last = now;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
