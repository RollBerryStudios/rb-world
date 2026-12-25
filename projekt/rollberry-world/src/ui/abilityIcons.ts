/**
 * Symbole der Heldenfähigkeiten (Tasten 1–4) und der Fähigkeits-Gegenstände (Tasten 5–8) sowie Klassenwappen.
 * Fähigkeiten: einfarbige Glyphen (currentColor) auf einem Siegel in der Farbe ihrer Klasse.
 * Gegenstände: das farbige Gegenstandssymbol aus icons.ts, sofern der Gegenstand bekannt ist.
 */
import { ITEM_MAP } from '../data/items';
import type { ClassId, IconSpec } from '../data/types';
import { esc, glyph } from './dom';
import { iconSvg } from './icons';

/** Vierzackiger Funke als Pfad */
function spark(x: number, y: number, r: number): string {
  const q = r * 0.28;
  return `M${x} ${y - r}L${x + q} ${y - q}L${x + r} ${y}L${x + q} ${y + q}L${x} ${y + r}L${x - q} ${y + q}L${x - r} ${y}L${x - q} ${y - q}Z`;
}

const INK = '#1a0f0a';

/** Glyphen (24×24) je Fähigkeit bzw. Gegenstands-Fähigkeit */
const ABILITY_GLYPHS: Record<string, string> = {
  // ── Kämpfer ──
  battle_cry:
    '<path d="M2.5 18.6c3.6.4 7.7-1.4 10.4-5.3l2.3-3.5 3.6 2.4-2.3 3.5c-2.7 4-7.6 5.9-13.4 4.9z" fill="currentColor"/>' +
    '<path d="M14.4 8.5l4.9 3.3" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>' +
    '<path d="M18.4 6l1.7-2.7M20.9 9.3l2.7-1.3M15.3 5.2l-.3-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>' +
    `<path d="M5.6 17.7l1-2.2M8.6 16.7l.9-2.4" stroke="${INK}" stroke-width="1" opacity=".45" stroke-linecap="round"/>`,
  stalwart:
    '<path d="M12 3.2l7 2.6v5.4c0 4.6-3 8-7 9.6-4-1.6-7-5-7-9.6V5.8z" fill="currentColor"/>' +
    `<path d="M12 6.8v10.6M8.4 10.8h7.2" stroke="${INK}" stroke-width="1.7" stroke-linecap="round" opacity=".45"/>` +
    '<path d="M3.1 4.4L1.5 3.2M20.9 4.4l1.6-1.2M2.4 12.2H.6M21.6 12.2h1.8M3.6 18.6l-1.4 1M20.4 18.6l1.4 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>',
  unstoppable:
    '<path d="M9.2 3.8h5.6v8.3l5.4 2.3c1 .4 1.7 1.4 1.7 2.5v2.4H9.2z" fill="currentColor"/>' +
    '<path d="M8.6 21h13.9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    `<path d="M9.2 15.6h12.6" stroke="${INK}" stroke-width="1" opacity=".4"/>` +
    '<path d="M1.6 8.2h5M.9 12.3h6M2 16.4h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>',
  // ── Magier ──
  light:
    '<circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" stroke-width="1" opacity=".45"/>' +
    '<circle cx="12" cy="12" r="4.6" fill="currentColor"/>' +
    '<path d="M12 1.4v2.7M12 19.9v2.7M1.4 12h2.7M19.9 12h2.7M4.5 4.5l1.9 1.9M17.6 17.6l1.9 1.9M4.5 19.5l1.9-1.9M17.6 6.4l1.9-1.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '<circle cx="10.4" cy="10.4" r="1.4" fill="#fff" opacity=".75"/>',
  sparks:
    '<path d="M2.6 21.4L19.8 5.4 22.6 14.6z" fill="currentColor" opacity=".24"/>' +
    '<path d="M2.6 21.4l8.4-11.2M2.6 21.4l12.4-5.4" stroke="currentColor" stroke-width="1.1" opacity=".55" stroke-linecap="round"/>' +
    `<path d="${spark(15.6, 8.6, 3.4)}${spark(20, 12.6, 2.4)}${spark(16.4, 16.6, 2.1)}${spark(10.6, 6, 1.7)}${spark(11.4, 13.4, 1.6)}" fill="currentColor"/>`,
  dragon_breath:
    '<path d="M1.8 10.6c1.4-3 4.4-4.6 7.9-4.2l1.8-3 .6 3.6c1.5.6 2.6 1.6 3.1 2.9l-4 1.5 4.1 1.3c-.7 2.1-2.7 3.3-5.1 3.3H6.6L4 18.6l-.5-4C2.3 13.6 1.6 12.1 1.8 10.6z" fill="currentColor"/>' +
    `<circle cx="8" cy="9.4" r=".95" fill="${INK}"/>` +
    '<path d="M14.6 11.6c2.9-2.2 5.6-2.5 8.4-1.4-1.4.9-2 1.9-1.8 3.1.3 1.7-.9 3.3-3.1 3.5-1.5.1-2.7-.6-3.3-1.8" fill="currentColor" opacity=".7"/>' +
    `<path d="${spark(21, 18.6, 1.6)}${spark(17.2, 19.8, 1.2)}" fill="currentColor"/>`,
  misty_step:
    '<path d="M2.2 9.4c2.5-2 5-2 7.5 0s5 2 7.5 0 3.6-1.5 4.6-1.5M2.2 14.2c2.5-2 5-2 7.5 0s5 2 7.5 0 3.6-1.5 4.6-1.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".5"/>' +
    '<path d="M6.4 21.6c-1.4 0-2.1-1.4-2-3 .1-1.8 1-3.1 2.2-3.1s1.8 1.5 1.6 3.2c-.2 1.6-.8 2.9-1.8 2.9z" fill="currentColor"/>' +
    '<path d="M17.4 8.4c-1.4 0-2.1-1.4-2-3 .1-1.8 1-3.1 2.2-3.1s1.8 1.5 1.6 3.2c-.2 1.6-.8 2.9-1.8 2.9z" fill="currentColor" opacity=".6"/>' +
    '<circle cx="12" cy="12" r=".9" fill="currentColor" opacity=".8"/><circle cx="14.2" cy="10.6" r=".7" fill="currentColor" opacity=".6"/><circle cx="9.6" cy="13.8" r=".7" fill="currentColor" opacity=".6"/>',
  // ── Schurke ──
  shadow:
    '<path d="M12 2.4c-4.4 0-7.6 3.6-7.6 8.4V21.6h15.2V10.8c0-4.8-3.2-8.4-7.6-8.4z" fill="currentColor"/>' +
    `<path d="M12 6.9c-2.6 0-4.4 2.2-4.4 5v3.6h8.8v-3.6c0-2.8-1.8-5-4.4-5z" fill="${INK}" opacity=".85"/>` +
    '<path d="M9.4 12.2l1.8.5M14.6 12.2l-1.8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>' +
    `<path d="M8 21.6l1.4-4.2M16 21.6l-1.4-4.2" stroke="${INK}" stroke-width=".9" opacity=".5"/>`,
  distraction:
    '<path d="M2.6 20.4C5.6 9 13.8 5.8 18.4 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="1.6 2.3" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M17.4 15.2c.6-1.6 2.8-2 3.9-.8 1.1 1.2.5 3.1-1.1 3.6-1.7.6-3.5-1.1-2.8-2.8z" fill="currentColor"/>' +
    '<path d="M15.8 20.4l-1.5 1.4M19.6 20.6v2M23 19.6l.9 1.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  smoke_bomb:
    '<circle cx="9.4" cy="15" r="6.1" fill="currentColor"/>' +
    '<path d="M13.2 10.7l2.2-2.3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
    '<path d="M15.8 7.6c.8-1.9 2.9-2.4 4.1-1.2 1.6-.6 3.1.8 2.6 2.4 1 1.2.1 3.1-1.6 3-1 1.1-2.9 1-3.5-.3-1.6-.2-2.4-2.4-1.6-3.9z" fill="currentColor" opacity=".55"/>' +
    '<circle cx="7.2" cy="12.8" r="1.7" fill="#fff" opacity=".35"/>',
  // ── Kleriker ──
  healing_light:
    '<path d="M12 21s-7.6-4.7-7.6-10.2A4.3 4.3 0 0 1 12 8.1a4.3 4.3 0 0 1 7.6 2.7C19.6 16.3 12 21 12 21z" fill="currentColor"/>' +
    `<path d="M12 10.6v6.2M8.9 13.7h6.2" stroke="${INK}" stroke-width="1.9" stroke-linecap="round" opacity=".5"/>` +
    '<path d="M12 1.6v3.2M4.4 3.8l1.7 2.3M19.6 3.8l-1.7 2.3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>',
  turn_undead:
    '<path d="M12 9.4c-3.6 0-6.1 2.4-6.1 5.7 0 1.8.8 3.1 2 3.9v2.6h8.2V19c1.2-.8 2-2.1 2-3.9 0-3.3-2.5-5.7-6.1-5.7z" fill="currentColor" opacity=".92"/>' +
    `<circle cx="9.6" cy="15" r="1.35" fill="${INK}"/><circle cx="14.4" cy="15" r="1.35" fill="${INK}"/>` +
    `<path d="M10.6 21.6V20M13.4 21.6V20M12 16.6l-.8 1.4h1.6z" stroke="${INK}" stroke-width=".9" fill="${INK}"/>` +
    '<path d="M12 1.2v3.6M5.4 3.6l1.9 2.6M18.6 3.6l-1.9 2.6M2.2 8.8l3.1 1M21.8 8.8l-3.1 1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  sanctuary:
    '<path d="M2.4 20.6a9.6 9.6 0 0 1 19.2 0z" fill="currentColor" opacity=".22"/>' +
    '<path d="M2.4 20.6a9.6 9.6 0 0 1 19.2 0" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<circle cx="12" cy="13.2" r="2.1" fill="currentColor"/><path d="M8.9 20.6c0-2.4 1.4-4.2 3.1-4.2s3.1 1.8 3.1 4.2z" fill="currentColor"/>' +
    '<path d="M1.2 20.8h21.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M12 4.2V1.8M17.6 6l1.4-1.7M6.4 6L5 4.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".75"/>',
  // ── Waldläufer ──
  track_sight:
    '<path d="M2.6 8.4S5.8 3.8 12 3.8s9.4 4.6 9.4 4.6-3.2 4.6-9.4 4.6S2.6 8.4 2.6 8.4z" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<circle cx="12" cy="8.4" r="2.4" fill="currentColor"/>' +
    '<ellipse cx="5.4" cy="17.6" rx="1.3" ry="1.8" fill="currentColor" opacity=".55"/><ellipse cx="9.6" cy="20.2" rx="1.3" ry="1.8" fill="currentColor" opacity=".7"/>' +
    '<ellipse cx="14.4" cy="17.4" rx="1.3" ry="1.8" fill="currentColor" opacity=".85"/><ellipse cx="18.8" cy="20" rx="1.3" ry="1.8" fill="currentColor"/>',
  soothe_beasts:
    '<path d="M11.6 12.4c-3 0-5.6 2.7-5.6 5.1 0 1.8 1.4 2.9 3 2.9 1 0 1.7-.5 2.6-.5s1.6.5 2.6.5c1.6 0 3-1.1 3-2.9 0-2.4-2.6-5.1-5.6-5.1z" fill="currentColor"/>' +
    '<ellipse cx="5.4" cy="10.2" rx="1.7" ry="2.2" fill="currentColor"/><ellipse cx="9.1" cy="6.9" rx="1.8" ry="2.4" fill="currentColor"/>' +
    '<ellipse cx="14.1" cy="6.9" rx="1.8" ry="2.4" fill="currentColor"/><ellipse cx="17.8" cy="10.2" rx="1.7" ry="2.2" fill="currentColor"/>' +
    '<path d="M20.4 6.4s-2.7-1.6-2.7-3.4a1.4 1.4 0 0 1 2.7-.7 1.4 1.4 0 0 1 2.7.7c0 1.8-2.7 3.4-2.7 3.4z" fill="currentColor" opacity=".85"/>',
  camouflage:
    '<circle cx="10" cy="5.6" r="2.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.6"/>' +
    '<path d="M4.4 21.4l1.2-8.4c.3-1.6 1.6-2.7 3.1-2.7h2.6c1.5 0 2.8 1.1 3.1 2.7l.6 4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.6" stroke-linecap="round"/>' +
    '<path d="M12.8 21.6c0-6.2 3.6-9.8 8.8-10.4-.4 5.4-3.8 9.4-8.8 10.4z" fill="currentColor"/>' +
    `<path d="M13.4 21l5.2-6.8" stroke="${INK}" stroke-width="1" opacity=".5"/>`,
  // ── Barde ──
  calming_song:
    '<path d="M9 17.6V5.6l11.2-2.6v12.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>' +
    '<path d="M9 9.2l11.2-2.6" stroke="currentColor" stroke-width="1.9"/>' +
    '<ellipse cx="6.4" cy="17.9" rx="3.1" ry="2.4" transform="rotate(-18 6.4 17.9)" fill="currentColor"/>' +
    '<ellipse cx="17.6" cy="15.5" rx="3.1" ry="2.4" transform="rotate(-18 17.6 15.5)" fill="currentColor"/>',
  inspiration:
    `<path d="${spark(12, 12, 9.6)}" fill="currentColor"/>` +
    `<path d="${spark(12, 12, 4.2)}" fill="#fff" opacity=".45"/>` +
    `<path d="${spark(19.6, 4.4, 2.6)}${spark(4.6, 19.4, 2)}${spark(19.8, 19.2, 1.5)}" fill="currentColor" opacity=".85"/>`,
  echo:
    '<circle cx="4.6" cy="12" r="2.4" fill="currentColor"/>' +
    '<path d="M8.8 8.1a5.6 5.6 0 0 1 0 7.8M12.4 5a9.8 9.8 0 0 1 0 14M16 2.2a13.8 13.8 0 0 1 0 19.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M20.2 7.6v6.1" stroke="currentColor" stroke-width="1.4" opacity=".75"/><ellipse cx="19" cy="14" rx="1.6" ry="1.2" fill="currentColor" opacity=".75"/>',
  // ── Gegenstände (Ersatz, falls kein Gegenstandssymbol existiert) ──
  holy_water:
    '<path d="M12 2.6c3.2 4.6 6.6 8.6 6.6 12.4a6.6 6.6 0 0 1-13.2 0c0-3.8 3.4-7.8 6.6-12.4z" fill="currentColor"/>' +
    `<path d="M12 10.4v8M8.9 13.6h6.2" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" opacity=".5"/>`,
  spark_powder:
    '<path d="M6 10.6c0-1.6 1.2-2.6 2.6-2.6h4.8c1.4 0 2.6 1 2.6 2.6l1.4 8.2c.3 1.6-.9 2.8-2.4 2.8H7c-1.5 0-2.7-1.2-2.4-2.8z" fill="currentColor"/>' +
    `<path d="M8.4 8l-.8-2.2h6.8L13.6 8" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M6.4 12.6h9.2" stroke="${INK}" stroke-width="1" opacity=".45"/>` +
    `<path d="${spark(18.6, 5, 2.6)}${spark(21.6, 10.4, 1.6)}${spark(14.4, 2.4, 1.4)}" fill="currentColor"/>`,
  bait_meat:
    '<path d="M14.6 3.4c3.6 0 6.2 2.6 6.2 6.2 0 4.2-3.8 6.4-7.4 6.4l-3.2 3.2a2.2 2.2 0 1 1-3 1.6 2.2 2.2 0 1 1 1.6-3l3.2-3.2c0-3.6 2.2-11.2 2.6-11.2z" fill="currentColor"/>' +
    `<path d="M14.8 6.6c1.8.2 3 1.4 3.2 3.2" stroke="#fff" stroke-width="1.2" fill="none" opacity=".45" stroke-linecap="round"/>`,
  smoke_ball:
    '<circle cx="12" cy="13.6" r="6.4" fill="currentColor"/>' +
    '<path d="M7.6 7.4c-.6-2 .8-3.8 2.8-3.6.8-1.6 3.4-1.6 4 .2 1.8-.2 2.8 1.6 1.8 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>' +
    '<circle cx="9.6" cy="11.4" r="1.7" fill="#fff" opacity=".3"/>',
  torch:
    '<path d="M10.2 11.4h3.6l-1 10.2h-1.6z" fill="currentColor" opacity=".8"/>' +
    '<path d="M9.4 10.4h5.2v2H9.4z" fill="currentColor"/>' +
    '<path d="M12 1.6c.9 2.8 3.8 3.9 3.8 6.6a3.8 3.8 0 0 1-7.6 0c0-1.6.9-2.6 1.6-3.4.2 1.1.7 1.8 1.4 2-.2-1.9 0-3.6.8-5.2z" fill="currentColor"/>',
};

/** Farbe des Siegels je Fähigkeit (Klassenfarbe) */
const ABILITY_TINT: Record<string, string> = {
  battle_cry: '#e8834a', stalwart: '#e8834a', unstoppable: '#e8834a',
  light: '#8fb0ff', sparks: '#8fb0ff', misty_step: '#8fb0ff',
  dragon_breath: '#ff9850',
  shadow: '#b9a2e0', distraction: '#b9a2e0', smoke_bomb: '#b9a2e0',
  healing_light: '#ffd86a', turn_undead: '#ffd86a', sanctuary: '#ffd86a',
  track_sight: '#9ad472', soothe_beasts: '#9ad472', camouflage: '#9ad472',
  calming_song: '#f29ac8', inspiration: '#f29ac8', echo: '#f29ac8',
  holy_water: '#9fd2ff', spark_powder: '#ffb05a', bait_meat: '#e88a72', smoke_ball: '#c0b8b0', torch: '#ffb85a',
};

const DEFAULT_TINT = '#ecd27e';

/** Glyphenname → bekanntes Fähigkeitssymbol? */
function abilityKey(...keys: (string | undefined)[]): string | null {
  for (const k of keys) if (k && ABILITY_GLYPHS[k]) return k;
  return null;
}

/** Farbton einer Fähigkeit (für Rahmen/Leuchten in der Leiste) */
export function abilityTint(id: string, icon?: string): string {
  const k = abilityKey(icon, id);
  return (k && ABILITY_TINT[k]) || DEFAULT_TINT;
}

/** Nur die Glyphe (einfarbig, currentColor) */
export function abilityGlyph(id: string, icon?: string, size = 24): string {
  const k = abilityKey(icon, id);
  if (k) return `<svg class="ab-glyph" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ABILITY_GLYPHS[k]}</svg>`;
  return glyph(icon && /^[a-z_]+$/.test(icon) ? icon : 'star', size);
}

/**
 * Vollständiges Symbol: Gegenstände als farbiges Gegenstandssymbol, Fähigkeiten als Glyphe auf einem
 * runden Siegel in Klassenfarbe.
 */
export function abilityIconHtml(opts: { id: string; icon?: string; kind?: 'ability' | 'item'; size?: number }): string {
  const size = opts.size ?? 40;
  if (opts.kind === 'item') {
    const def = ITEM_MAP[opts.id] ?? (opts.icon ? ITEM_MAP[opts.icon] : undefined);
    if (def) return `<span class="ab-icon ab-icon--item">${iconSvg(def.icon, size)}</span>`;
  }
  const tint = abilityTint(opts.id, opts.icon);
  return `<span class="ab-icon" style="--ab:${esc(tint)}">${abilityGlyph(opts.id, opts.icon, Math.round(size * 0.62))}</span>`;
}

// ───────────────────────────── Klassenwappen ─────────────────────────────

/** Darstellung der Klassen in der Oberfläche (Farbe und Symbol – unabhängig von den Spieldaten) */
export const CLASS_STYLE: Record<ClassId, { color: string; icon: IconSpec }> = {
  fighter: { color: '#d8763c', icon: { shape: 'longsword', color: '#c8ccd4', accent: '#8a2a1e' } },
  wizard: { color: '#7f9cf0', icon: { shape: 'staff', color: '#7a5434', accent: '#8fb0ff' } },
  rogue: { color: '#a98fd6', icon: { shape: 'dagger', color: '#c8ccd4', accent: '#3a2a4a' } },
  cleric: { color: '#e8c050', icon: { shape: 'holy_symbol', color: '#e8c050', accent: '#fff4c0' } },
  ranger: { color: '#7fbf5a', icon: { shape: 'bow', color: '#9a6a38', accent: '#4a6a2a' } },
  bard: { color: '#e886b8', icon: { shape: 'lute', color: '#b07a40', accent: '#e886b8' } },
};

/** Klassenwappen als HTML (Symbol auf dunklem Grund in Klassenfarbe) */
export function classEmblemHtml(id: ClassId, size = 40): string {
  const st = CLASS_STYLE[id] ?? CLASS_STYLE.fighter;
  return `<span class="cls-emblem" style="--cc:${esc(st.color)};width:${size}px;height:${size}px">${iconSvg(st.icon, Math.round(size * 0.8))}</span>`;
}
