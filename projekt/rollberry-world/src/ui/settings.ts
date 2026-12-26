/**
 * Einstellungen in fünf Bereichen (Spiel, Grafik, Ton, Steuerung, Anzeige) – jede Änderung wirkt sofort.
 * Je Zeile: links Bezeichnung und, wo nötig, ein Satz Erklärung, rechts das Bedienelement.
 */
import { QUALITY_NAME } from '../engine/quality';
import { autoQualityInfo, UI_SCALES } from '../settings';
import { ACTIONS, DEFAULT_KEYMAP, isDefaultKeymap, keyLabel, rebind, sanitizeKeymap, type ActionId } from '../systems/keymap';
import type { Quality, Settings } from './api';
import type { Layer, UICtx } from './ctx';
import { button, fmtDec, h } from './dom';
import { createWindow, keepFocus, tabs } from './modal';

type Section = 'game' | 'graphics' | 'sound' | 'controls' | 'display';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'game', label: 'Spiel' },
  { id: 'graphics', label: 'Grafik' },
  { id: 'sound', label: 'Ton' },
  { id: 'controls', label: 'Steuerung' },
  { id: 'display', label: 'Anzeige' },
];

const DANGER_TEXT: Record<Settings['difficulty'], string> = {
  story: 'Kreaturen bemerken dich später, eine Berührung kostet halb so viel Leben.',
  normal: 'Gefahren sind spürbar, aber gut zu meistern.',
  hard: 'Kreaturen sind wachsamer, eine Berührung kostet mehr Leben.',
};

const FRAME_LIMIT_TEXT: Record<NonNullable<Settings['frameLimit']>, string> = {
  auto: '60 Bilder/s; gleichmäßige 30, wenn der Rechner 60 nicht halten kann oder im Akkubetrieb.',
  '30': 'Fest 30 Bilder/s – ruhig und sparsam.',
  '60': 'Fest 60 Bilder/s – auch im Akkubetrieb.',
  off: 'So viele Bilder, wie der Bildschirm zeigt. Braucht am meisten Strom.',
};

const QUALITY_TEXT: Record<Quality, string> = {
  low: 'Ohne Nachbearbeitung und Kantenglättung, kurze Sichtweite, wenige Lichter – für schwache Rechner.',
  medium: 'Schnelle Kantenglättung, kürzere Schatten- und Sichtweite, weniger Gras und Lichter.',
  high: 'Volle Schatten, Sichtweite, Lichter und Kantenglättung – braucht eine kräftige Grafikkarte.',
  ultra: 'Wie „Hoch“, dazu feine Schatten nahe der Figur, zurückstrahlendes Licht, Dunst mit Lichtbahnen und ruhigere Kanten – für sehr kräftige Grafikkarten.',
};

/** Erklärung unter der Qualitätswahl: bei „Auto“ mit der gewählten Stufe und dem Grund */
function qualityNote(s: Settings): string {
  if (!s.autoQuality) return QUALITY_TEXT[s.quality] ?? '';
  const info = autoQualityInfo();
  return `Passt die Stufe an deinen Rechner an. Gewählt: ${QUALITY_NAME[s.quality]}${info?.reason ? ` (${info.reason})` : ''}.`;
}

let lastSection: Section = 'game';

export function createSettings(ctx: UICtx): Layer {
  const api = ctx.api;
  let section: Section = lastSection;
  const win = createWindow({ title: 'Einstellungen', cls: 'settings', onClose: () => layer.requestClose() });
  const tabsHost = h('div', { class: 'set__tabs' });
  const page = h('div', { class: 'set' });
  win.body.append(tabsHost, page);
  win.actions.append(button('Auf Grundwerte zurücksetzen', () => void reset(), { variant: 'ghost' }));

  function update(p: Partial<Settings>): void {
    try {
      api.updateSettings(p);
    } catch (err) {
      win.status.show(`Einstellung konnte nicht übernommen werden: ${String((err as Error)?.message ?? err)}`, 'bad');
    }
    ctx.settingsChanged();
  }

  async function reset(): Promise<void> {
    const i = await ctx.confirm('Auf Grundwerte zurücksetzen', 'Sollen alle Einstellungen auf ihre Grundwerte zurückgesetzt werden?', ['Zurücksetzen', 'Abbrechen']);
    if (i !== 0 || !ctx.hasLayer(layer)) return;
    try {
      api.resetSettings();
    } catch (err) {
      console.warn(err);
    }
    ctx.settingsChanged();
    render();
    win.status.show('Alle Einstellungen wurden zurückgesetzt.', 'ok');
  }

  // ───────────── Zeilen ─────────────

  function row(label: string, control: Node, note?: string | HTMLElement): HTMLElement {
    return h('div', { class: 'set__row' }, h('div', { class: 'set__text' }, h('div', { class: 'set__label', text: label }), typeof note === 'string' ? h('p', { class: 'set__note', text: note }) : note ?? null), h('div', { class: 'set__control' }, control));
  }

  function slider(label: string, key: keyof Settings, min: number, max: number, step: number, value: number, fmt: (v: number) => string, note?: string): HTMLElement {
    const out = h('span', { class: 'set__value', text: fmt(value) });
    const input = h('input', { class: 'ui-range', type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label, 'data-key': key });
    const sync = () => input.style.setProperty('--pos', `${((Number(input.value) - min) / (max - min)) * 100}%`);
    sync();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      sync();
      update({ [key]: v } as Partial<Settings>);
    });
    return row(label, h('div', { class: 'set__slider' }, input, out), note);
  }

  function toggle(label: string, key: keyof Settings, value: boolean, note?: string): HTMLElement {
    let v = value;
    const b = h('button', { class: `ui-toggle${v ? ' is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': v ? 'true' : 'false', 'aria-label': label, 'data-key': key }, h('span', { class: 'ui-toggle__knob' }));
    b.addEventListener('click', () => {
      v = !v;
      b.classList.toggle('is-on', v);
      b.setAttribute('aria-checked', v ? 'true' : 'false');
      ctx.sound('ui_click');
      update({ [key]: v } as Partial<Settings>);
    });
    return row(label, b, note);
  }

  /** Auswahl aus wenigen Möglichkeiten; `note` nennt die Wirkung der gewählten */
  function choice<T extends string>(label: string, opts: { id: T; label: string }[], value: T, onPick: (id: T) => void, note?: (id: T) => string, attr = 'data-value'): HTMLElement {
    const noteEl = note ? h('p', { class: 'set__note', text: note(value) }) : undefined;
    const group = h('div', { class: 'ui-choices' });
    for (const o of opts) {
      const b = h('button', { class: `ui-choice${o.id === value ? ' is-active' : ''}`, type: 'button', text: o.label, [attr]: o.id });
      b.addEventListener('click', () => {
        for (const x of Array.from(group.children)) x.classList.toggle('is-active', x === b);
        ctx.sound('ui_click');
        onPick(o.id);
        if (note && noteEl) noteEl.textContent = note(o.id);
      });
      group.appendChild(b);
    }
    return row(label, group, noteEl);
  }

  const pct = (v: number) => `${Math.round(v * 100)} %`;

  // ───────────── Bereiche ─────────────

  function gameRows(s: Settings): HTMLElement[] {
    return [
      choice<Settings['difficulty']>('Gefahr', [
        { id: 'story', label: 'Entspannt' },
        { id: 'normal', label: 'Normal' },
        { id: 'hard', label: 'Gefährlich' },
      ], s.difficulty, (v) => update({ difficulty: v }), (v) => DANGER_TEXT[v]),
      choice<Settings['textSpeed']>('Text im Gespräch', [
        { id: 'slow', label: 'Langsam' },
        { id: 'normal', label: 'Normal' },
        { id: 'fast', label: 'Schnell' },
        { id: 'instant', label: 'Sofort' },
      ], s.textSpeed, (v) => update({ textSpeed: v })),
      toggle('Filmische Gespräche', 'cinematicDialog', s.cinematicDialog, 'Die Kamera rückt nah an dein Gegenüber heran.'),
      toggle('Tipps', 'showHints', s.showHints !== false, 'Kurze Hinweise, wenn du etwas zum ersten Mal erlebst.'),
      toggle('Pause bei Fensterwechsel', 'pauseOnBlur', s.pauseOnBlur !== false),
    ];
  }

  function graphicsRows(s: Settings): HTMLElement[] {
    return [
      choice<Quality | 'auto'>('Qualität', [
        { id: 'auto', label: 'Auto' },
        { id: 'low', label: 'Niedrig' },
        { id: 'medium', label: 'Mittel' },
        { id: 'high', label: 'Hoch' },
        { id: 'ultra', label: 'Ultra' },
      ], s.autoQuality ? 'auto' : s.quality, (v) => {
        if (v === 'auto') update({ autoQuality: true, quality: autoQualityInfo()?.tier ?? s.quality });
        else update({ autoQuality: false, quality: v });
      }, () => qualityNote(current() ?? s), 'data-quality'),
      choice<NonNullable<Settings['frameLimit']>>('Bildrate', [
        { id: 'auto', label: 'Auto' },
        { id: '30', label: '30' },
        { id: '60', label: '60' },
        { id: 'off', label: 'Frei' },
      ], s.frameLimit ?? 'auto', (v) => update({ frameLimit: v }), (v) => FRAME_LIMIT_TEXT[v]),
      slider('Sichtfeld', 'fov', 50, 90, 1, s.fov, (v) => `${Math.round(v)}°`),
      slider('Auflösung', 'renderScale', 0.5, 1, 0.05, s.renderScale, pct, 'Niedriger ist schneller.'),
      toggle('Auflösung anpassen', 'adaptiveResolution', s.adaptiveResolution, 'Senkt die Auflösung kurz, wenn das Bild ruckelt.'),
      toggle('Kantenglättung MSAA', 'msaa', !!s.msaa, 'Nur auf „Hoch“: schärfere Kanten, kostet deutlich mehr Leistung.'),
      toggle('Umgebungsverdeckung', 'ambientOcclusion', s.ambientOcclusion !== false, 'Weiche Schatten in Ecken und unter Gegenständen.'),
      ...(ctx.isInGame() || !api.runBenchmarkReport ? [] : [row('Leistungstest', button('Starten', () => void bench()), 'Misst sechs Szenen, dauert etwa zwei Minuten.')]),
    ];
  }

  function soundRows(s: Settings): HTMLElement[] {
    return [
      slider('Gesamt', 'masterVolume', 0, 1, 0.01, s.masterVolume, pct),
      slider('Musik', 'musicVolume', 0, 1, 0.01, s.musicVolume, pct),
      slider('Umgebung', 'ambientVolume', 0, 1, 0.01, s.ambientVolume, pct, 'Wind, Fluss, Vögel, Stimmengewirr'),
      slider('Effekte', 'effectsVolume', 0, 1, 0.01, s.effectsVolume, pct, 'Schritte, Türen, Münzen, Oberfläche'),
    ];
  }

  function displayRows(s: Settings): HTMLElement[] {
    return [
      choice<string>('Größe der Oberfläche', UI_SCALES.map((v) => ({ id: String(v), label: pct(v) })), String(s.uiScale ?? 1), (v) => update({ uiScale: Number(v) })),
      toggle('Übersichtskarte', 'showMinimap', s.showMinimap !== false, 'Oben rechts; die Raute zeigt das Ziel des verfolgten Auftrags.'),
      toggle('Kompass', 'showCompass', s.showCompass, 'Himmelsrichtungen und Ziele als Streifen am oberen Rand.'),
      toggle('Bildrate anzeigen', 'showFps', s.showFps),
      toggle('Blitze abschwächen', 'reduceFlashes', !!s.reduceFlashes, 'Gewitter hellen das Bild nur noch schwach auf.'),
    ];
  }

  function controlRows(s: Settings): HTMLElement[] {
    return [
      slider('Mausempfindlichkeit', 'mouseSensitivity', 0.25, 3, 0.05, s.mouseSensitivity, (v) => `${fmtDec(v, 2)}×`),
      toggle('Maus-Y umkehren', 'invertY', s.invertY),
      toggle('Rennen umschalten', 'runToggle', !!s.runToggle, 'Einmal drücken statt halten.'),
      keysSection(s),
    ];
  }

  /** Leistungstest (nur im Hauptmenü): misst Standardszenen und bietet den Bericht zum Kopieren an */
  async function bench(): Promise<void> {
    layer.requestClose();
    ctx.notify('Leistungstest startet – bitte etwa zwei Minuten nichts bedienen.', 'info');
    try {
      const r = await api.runBenchmarkReport!();
      console.info(r.text);
      const i = await ctx.confirm('Leistungstest', r.summary, ['Bericht kopieren', 'Schließen']);
      if (i === 0) {
        try {
          await navigator.clipboard.writeText(r.text);
          ctx.notify('Bericht in die Zwischenablage kopiert.', 'info');
        } catch {
          ctx.notify('Kopieren nicht möglich – der Bericht steht in der Browser-Konsole.', 'warning');
        }
      }
    } catch (err) {
      ctx.notify(`Leistungstest abgebrochen: ${String((err as Error)?.message ?? err)}`, 'error');
    }
  }

  /** laufende Tastenerfassung beenden (Fenster schließt, neue Erfassung, Taste gedrückt) */
  let stopCapture: () => void = () => {};

  /**
   * Tastenbelegung: je Aktion eine Schaltfläche mit der Taste. Klick → nächste gedrückte Taste wird übernommen
   * (Esc bricht ab). Liegt die Taste schon auf einer anderen Aktion, tauschen beide.
   */
  function keysSection(s: Settings): HTMLElement {
    let map = sanitizeKeymap(s.keys);
    const HINT = 'Taste anklicken, dann die neue drücken. Pfeiltasten, Eingabe, 1–8, Esc und F-Tasten bleiben fest.';
    const note = h('p', { class: 'set__note', text: HINT });
    const list = h('div', { class: 'set__keys' });
    const resetBtn = button('Standardbelegung', () => {
      stopCapture();
      map = { ...DEFAULT_KEYMAP };
      note.textContent = HINT;
      update({ keys: map });
      draw();
    }, { variant: 'small' });
    const labelOf = (id: ActionId) => ACTIONS.find((a) => a.id === id)?.label ?? id;
    const draw = (): void => {
      list.replaceChildren(
        ...ACTIONS.map((a) => {
          const kbd = h('kbd', { class: 'ui-key', text: keyLabel(map[a.id]) });
          const btn = h('button', { class: 'set__keybtn', type: 'button', 'data-action': a.id, 'aria-label': `${a.label}: Taste ${keyLabel(map[a.id])} ändern` }, h('span', { text: a.label }), kbd);
          btn.addEventListener('click', () => begin(a.id, btn, kbd));
          return btn;
        }),
      );
      resetBtn.toggleAttribute('disabled', isDefaultKeymap(map));
    };
    const begin = (action: ActionId, btn: HTMLElement, kbd: HTMLElement): void => {
      stopCapture();
      btn.classList.add('is-capturing');
      kbd.textContent = '…';
      note.textContent = `Neue Taste für „${labelOf(action)}“ drücken – Esc bricht ab.`;
      const onKey = (e: KeyboardEvent): void => {
        e.preventDefault();
        e.stopImmediatePropagation();
        stopCapture();
        if (e.code === 'Escape') note.textContent = HINT;
        else {
          const r = rebind(map, action, e.code);
          if (r.ok) {
            map = r.map;
            ctx.sound('ui_click');
            note.textContent = r.swapped ? `Getauscht: „${labelOf(r.swapped)}“ liegt jetzt auf ${keyLabel(map[r.swapped])}.` : HINT;
            update({ keys: map });
          } else {
            ctx.sound('ui_error');
            note.textContent = r.reason;
          }
        }
        draw();
      };
      window.addEventListener('keydown', onKey, true);
      stopCapture = () => {
        window.removeEventListener('keydown', onKey, true);
        stopCapture = () => {};
      };
    };
    draw();
    return h('section', { class: 'set__keysec' }, h('div', { class: 'set__row set__row--head' }, h('div', { class: 'set__text' }, h('div', { class: 'set__label', text: 'Tastenbelegung' }), note), h('div', { class: 'set__control' }, resetBtn)), list);
  }

  // ───────────── Gesamt ─────────────

  function current(): Settings | null {
    try {
      return api.getSettings();
    } catch {
      return null;
    }
  }

  function render(): void {
    stopCapture();
    const s = current();
    if (!s) return;
    keepFocus(win.el, () => build(s));
  }

  function build(s: Settings): void {
    tabsHost.replaceChildren(
      tabs<Section>(SECTIONS, section, (id) => {
        if (id === section) return;
        section = lastSection = id;
        ctx.sound('ui_click');
        render();
        page.scrollTop = 0;
      }),
    );
    const rows: Record<Section, (s: Settings) => HTMLElement[]> = { game: gameRows, graphics: graphicsRows, sound: soundRows, controls: controlRows, display: displayRows };
    page.replaceChildren(...rows[section](s));
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'settings',
    el: win.el,
    refresh: render,
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => {
      stopCapture();
      win.status.dispose();
    },
  };
  render();
  return layer;
}
