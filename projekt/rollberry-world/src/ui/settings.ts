/**
 * Einstellungen: Abenteuer (Gefahr, Gespräche), Klang, Grafik, Steuerung, Anzeige – wirken sofort.
 */
import { autoQualityInfo, UI_SCALES } from '../settings';
import { ACTIONS, DEFAULT_KEYMAP, isDefaultKeymap, keyLabel, rebind, sanitizeKeymap, type ActionId } from '../systems/keymap';
import type { Quality, Settings } from './api';
import type { Layer, UICtx } from './ctx';
import { button, fmtDec, glyph, h } from './dom';
import { createWindow } from './modal';

/** Segmentierte Auswahl (gleiche Gestaltung wie Grafikqualität) */
function segmented<T extends string>(opts: { id: T; label: string; tip?: string }[], value: T, onPick: (id: T) => void): HTMLDivElement {
  const row = h('div', { class: 'ui-choices ui-choices--seg' });
  for (const o of opts) {
    const b = h('button', { class: `ui-choice${o.id === value ? ' is-active' : ''}`, type: 'button', text: o.label, tip: o.tip, 'data-value': o.id });
    b.addEventListener('click', () => {
      for (const x of Array.from(row.children)) x.classList.toggle('is-active', x === b);
      onPick(o.id);
    });
    row.appendChild(b);
  }
  return row;
}

const DANGER_TEXT: Record<Settings['difficulty'], string> = {
  story: 'Entspannt: Kreaturen bemerken dich später, und eine Berührung kostet nur halb so viel Leben. Ideal zum Erkunden und Genießen.',
  normal: 'Normal: So ist die Welt gedacht – Gefahren sind spürbar, aber gut zu meistern.',
  hard: 'Gefährlich: Kreaturen sind wachsamer und eine Berührung kostet mehr Leben. Für alle, die das Herzklopfen suchen.',
};

const QUALITY_NAME: Record<Quality, string> = { low: 'Niedrig', medium: 'Mittel', high: 'Hoch' };

const FRAME_LIMIT_TEXT: Record<NonNullable<Settings['frameLimit']>, string> = {
  auto: 'Automatisch: 60 Bilder/s; gleichmäßige 30, wenn der Rechner 60 nicht halten kann oder im Akkubetrieb.',
  '30': 'Fest 30 Bilder/s – ruhig und sparsam, ideal für Laptops.',
  '60': 'Fest 60 Bilder/s – auch im Akkubetrieb.',
  off: 'Unbegrenzt: so viele Bilder, wie der Bildschirm zeigt (z. B. 120 oder 144 Hz). Braucht am meisten Strom.',
};

const QUALITY_TEXT: Record<Quality, string> = {
  low: 'Niedrig: ohne Nachbearbeitung und Kantenglättung, kurze Sichtweite, wenige Lichter – für schwache Rechner.',
  medium: 'Mittel: abendliches Leuchten und schnelle Kantenglättung, kürzere Schatten- und Sichtweite, weniger Gras und Lichter.',
  high: 'Hoch: volle Schatten, Sichtweite, Lichter und Kantenglättung – braucht eine kräftige Grafikkarte.',
};

/** Erklärung unter der Qualitätswahl: bei „Automatisch“ mit der gewählten Stufe und dem Grund */
function qualityNote(s: Settings): string {
  if (!s.autoQuality) return QUALITY_TEXT[s.quality] ?? '';
  const info = autoQualityInfo();
  const why = info?.reason ? ` (${info.reason})` : '';
  return `Automatisch: passt die Grafik an deinen Rechner an – stuft bei anhaltendem Ruckeln ab und hebt bei viel gemessener Reserve eine Stufe an. Gewählt: ${QUALITY_NAME[s.quality]}${why}.`;
}

export function createSettings(ctx: UICtx): Layer {
  const api = ctx.api;
  const win = createWindow({ title: 'Einstellungen', cls: 'settings', icon: 'gear', onClose: () => layer.requestClose() });
  const grid = h('div', { class: 'set' });
  win.body.appendChild(grid);
  win.actions.append(
    button('Standard wiederherstellen', () => void reset(), { variant: 'ghost', tip: 'Alle Einstellungen auf die Grundwerte zurücksetzen' }),
    button('Fertig', () => layer.requestClose(), { variant: 'primary' }),
  );

  function update(p: Partial<Settings>): void {
    try {
      api.updateSettings(p);
    } catch (err) {
      win.status.show(`Einstellung konnte nicht übernommen werden: ${String((err as Error)?.message ?? err)}`, 'bad');
    }
    ctx.settingsChanged();
  }

  async function reset(): Promise<void> {
    const i = await ctx.confirm('Standard wiederherstellen', 'Sollen alle Einstellungen auf ihre Grundwerte zurückgesetzt werden?', ['Zurücksetzen', 'Abbrechen']);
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

  /** Leistungstest (nur im Hauptmenü): misst Standardszenen und bietet den Bericht zum Kopieren an */
  function benchRow(): HTMLElement {
    const run = async () => {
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
    };
    return h(
      'div',
      { class: 'ui-field ui-field--toggle set__field', tip: 'Misst sechs typische Szenen und die Kosten einzelner Grafikteile – für Rückmeldungen zur Leistung auf deinem Rechner.' },
      h('span', { class: 'ui-field__label', text: 'Leistungstest' }),
      button('Starten', () => void run(), { variant: 'ghost' }),
    );
  }

  function slider(label: string, key: keyof Settings, min: number, max: number, step: number, value: number, fmt: (v: number) => string, tip?: string): HTMLElement {
    const out = h('span', { class: 'ui-field__value', text: fmt(value) });
    const input = h('input', { class: 'ui-range', type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label, 'data-key': key });
    const sync = () => input.style.setProperty('--fill', `${((Number(input.value) - min) / (max - min)) * 100}%`);
    sync();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      sync();
      update({ [key]: v } as Partial<Settings>);
    });
    return h('div', { class: 'ui-field set__field', tip }, h('div', { class: 'ui-field__row' }, h('label', { class: 'ui-field__label', text: label }), out), input);
  }

  function toggle(label: string, key: keyof Settings, value: boolean, tip?: string): HTMLElement {
    const b = h('button', { class: `ui-toggle${value ? ' is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': value ? 'true' : 'false', 'aria-label': label, 'data-key': key }, h('span', { class: 'ui-toggle__knob' }));
    const state = h('span', { class: 'ui-toggle__state', text: value ? 'An' : 'Aus' });
    let v = value;
    const flip = () => {
      v = !v;
      b.classList.toggle('is-on', v);
      b.setAttribute('aria-checked', v ? 'true' : 'false');
      state.textContent = v ? 'An' : 'Aus';
      ctx.sound('ui_click');
      update({ [key]: v } as Partial<Settings>);
    };
    b.addEventListener('click', flip);
    const row = h('div', { class: 'ui-field ui-field--toggle set__field', tip }, h('span', { class: 'ui-field__label', text: label }), h('span', { class: 'ui-toggle-wrap' }, state, b));
    return row;
  }

  function quality(s: Settings): HTMLElement {
    const row = h('div', { class: 'ui-choices ui-choices--seg' });
    const note = h('p', { class: 'set__note', text: qualityNote(s) });
    const opts: { id: Quality | 'auto'; label: string; tip: string }[] = [
      { id: 'auto', label: 'Auto', tip: 'Automatisch: Stufe nach erkannter Grafikleistung, bei anhaltendem Ruckeln niedriger' },
      { id: 'low', label: 'Niedrig', tip: QUALITY_TEXT.low },
      { id: 'medium', label: 'Mittel', tip: QUALITY_TEXT.medium },
      { id: 'high', label: 'Hoch', tip: QUALITY_TEXT.high },
    ];
    const active = s.autoQuality ? 'auto' : s.quality;
    for (const o of opts) {
      const b = h('button', { class: `ui-choice${o.id === active ? ' is-active' : ''}`, type: 'button', text: o.label, tip: o.tip, 'data-quality': o.id });
      b.addEventListener('click', () => {
        for (const x of Array.from(row.children)) x.classList.toggle('is-active', x === b);
        ctx.sound('ui_click');
        if (o.id === 'auto') update({ autoQuality: true, quality: autoQualityInfo()?.tier ?? s.quality });
        else update({ autoQuality: false, quality: o.id });
        try {
          note.textContent = qualityNote(api.getSettings());
        } catch {
          /* Anzeige bleibt */
        }
      });
      row.appendChild(b);
    }
    return h(
      'div',
      { class: 'ui-field set__field', tip: 'Schatten, Sichtweite, Pflanzendichte, Lichter und Kantenglättung' },
      h('span', { class: 'ui-field__label', text: 'Grafikqualität' }),
      row,
      note,
    );
  }

  /** Bildratenbegrenzung (siehe engine/perf/frameLimiter.ts) */
  function frameLimit(s: Settings): HTMLElement {
    const note = h('p', { class: 'set__note', text: FRAME_LIMIT_TEXT[s.frameLimit ?? 'auto'] });
    return h(
      'div',
      { class: 'ui-field set__field', tip: 'Höchstens so viele Bilder pro Sekunde. Gleichmäßige 30 wirken ruhiger als schwankende 40–60 und schonen Akku und Lüfter.' },
      h('span', { class: 'ui-field__label', text: 'Bildrate' }),
      segmented<NonNullable<Settings['frameLimit']>>([
        { id: 'auto', label: 'Auto' },
        { id: '30', label: '30' },
        { id: '60', label: '60' },
        { id: 'off', label: 'Frei', tip: 'Unbegrenzt – so oft, wie der Bildschirm aktualisiert' },
      ], s.frameLimit ?? 'auto', (v) => {
        ctx.sound('ui_click');
        note.textContent = FRAME_LIMIT_TEXT[v];
        update({ frameLimit: v });
      }),
      note,
    );
  }

  /** Oberflächengröße (Schrift, Fenster, HUD) – wirkt sofort */
  function uiScaleField(s: Settings): HTMLElement {
    const cur = String(s.uiScale ?? 1);
    return h(
      'div',
      { class: 'ui-field set__field', tip: 'Größe von Schrift, Fenstern und Anzeigen – zusätzlich zur automatischen Anpassung an die Bildschirmgröße.' },
      h('span', { class: 'ui-field__label', text: 'Oberflächengröße' }),
      segmented<string>(UI_SCALES.map((v) => ({ id: String(v), label: `${Math.round(v * 100)} %` })), cur, (v) => {
        ctx.sound('ui_click');
        update({ uiScale: Number(v) });
      }),
    );
  }

  const pct = (v: number) => `${Math.round(v * 100)} %`;

  /** Abenteuer: Gefahr durch Kreaturen, Gesprächsdarstellung */
  function adventure(s: Settings): HTMLElement {
    const pick = <K extends 'difficulty' | 'textSpeed'>(key: K) => (v: Settings[K]) => {
      ctx.sound('ui_click');
      update({ [key]: v } as Partial<Settings>);
      if (key === 'difficulty') dangerNote.textContent = DANGER_TEXT[v as Settings['difficulty']] ?? '';
    };
    const dangerNote = h('p', { class: 'set__note', text: DANGER_TEXT[s.difficulty] ?? '' });
    return h(
      'section',
      { class: 'set__sec parch set__sec--wide' },
      h('h3', { class: 'set__h', html: `${glyph('compass', 16)}<span>Abenteuer</span>` }),
      h(
        'div',
        { class: 'set__cols' },
        h(
          'div',
          { class: 'ui-field set__field set__field--danger', tip: 'Wie aufmerksam Kreaturen sind und wie viel Leben eine Berührung kostet. Jederzeit änderbar.' },
          h('span', { class: 'ui-field__label', text: 'Gefahr' }),
          segmented<Settings['difficulty']>([
            { id: 'story', label: 'Entspannt' },
            { id: 'normal', label: 'Normal' },
            { id: 'hard', label: 'Gefährlich' },
          ], s.difficulty, pick('difficulty')),
          dangerNote,
        ),
        h(
          'div',
          { class: 'set__stack' },
          h(
            'div',
            { class: 'ui-field set__field', tip: 'Wie schnell der Text im Gespräch erscheint. Ein Klick oder die Leertaste zeigt ihn sofort ganz.' },
            h('span', { class: 'ui-field__label', text: 'Textgeschwindigkeit' }),
            segmented<Settings['textSpeed']>([
              { id: 'slow', label: 'Langsam' },
              { id: 'normal', label: 'Normal' },
              { id: 'fast', label: 'Schnell' },
              { id: 'instant', label: 'Sofort' },
            ], s.textSpeed, pick('textSpeed')),
          ),
          toggle('Filmische Gespräche', 'cinematicDialog', s.cinematicDialog, 'Die Kamera rückt im Gespräch nah an dein Gegenüber heran – wie in einem Film.'),
        ),
      ),
    );
  }

  /** laufende Tastenerfassung beenden (Fenster schließt, neue Erfassung, Taste gedrückt) */
  let stopCapture: () => void = () => {};

  /**
   * Tastenbelegung: je Aktion eine Schaltfläche mit der Taste. Klick → nächste gedrückte Taste wird übernommen
   * (Esc bricht ab). Liegt die Taste schon auf einer anderen Aktion, tauschen beide.
   */
  function keysSection(s: Settings): HTMLElement {
    let map = sanitizeKeymap(s.keys);
    const HINT = 'Klick auf eine Taste, dann die neue drücken. Pfeiltasten, Eingabe, 1–8, Esc und F-Tasten bleiben fest.';
    const note = h('p', { class: 'set__note', text: HINT });
    const list = h('div', { class: 'set__keys' });
    const resetBtn = button('Standardbelegung', () => {
      stopCapture();
      map = { ...DEFAULT_KEYMAP };
      note.textContent = HINT;
      update({ keys: map });
      draw();
    }, { variant: 'ghost' });
    const labelOf = (id: ActionId) => ACTIONS.find((a) => a.id === id)?.label ?? id;
    const draw = (): void => {
      list.replaceChildren();
      let group = '';
      for (const a of ACTIONS) {
        if (a.group !== group) {
          group = a.group;
          list.appendChild(h('div', { class: 'set__keygroup', text: group }));
        }
        const kbd = h('kbd', { class: 'ui-key', text: keyLabel(map[a.id]) });
        const btn = h('button', { class: 'set__keybtn', type: 'button', 'data-action': a.id, 'aria-label': `${a.label}: Taste ${keyLabel(map[a.id])} ändern` }, kbd);
        btn.addEventListener('click', () => begin(a.id, btn, kbd));
        list.appendChild(h('div', { class: 'set__keyrow' }, h('span', { class: 'ui-field__label', text: a.label }), btn));
      }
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
    return h('section', { class: 'set__sec parch' }, h('h3', { class: 'set__h', html: `${glyph('hand', 16)}<span>Tastenbelegung</span>` }), note, list, h('div', { class: 'set__keyreset' }, resetBtn));
  }

  function render(): void {
    stopCapture();
    let s: Settings;
    try {
      s = api.getSettings();
    } catch {
      return;
    }
    grid.replaceChildren(
      adventure(s),
      h(
        'section',
        { class: 'set__sec parch' },
        h('h3', { class: 'set__h', html: `${glyph('bell', 16)}<span>Klang</span>` }),
        slider('Gesamtlautstärke', 'masterVolume', 0, 1, 0.01, s.masterVolume, pct),
        slider('Musik', 'musicVolume', 0, 1, 0.01, s.musicVolume, pct),
        slider('Umgebung', 'ambientVolume', 0, 1, 0.01, s.ambientVolume, pct, 'Wind, Fluss, Vögel, Stimmengewirr'),
        slider('Effekte', 'effectsVolume', 0, 1, 0.01, s.effectsVolume, pct, 'Schritte, Türen, Münzen, Oberfläche'),
      ),
      h(
        'section',
        { class: 'set__sec parch' },
        h('h3', { class: 'set__h', html: `${glyph('sun', 16)}<span>Grafik</span>` }),
        quality(s),
        slider('Auflösung', 'renderScale', 0.5, 1, 0.05, s.renderScale, pct, 'Interne Bildauflösung – niedriger ist schneller'),
        toggle('Auflösung anpassen', 'adaptiveResolution', s.adaptiveResolution, 'Senkt die Auflösung kurzzeitig, wenn das Bild ruckelt, und hebt sie wieder an, sobald es flüssig läuft.'),
        toggle('Kantenglättung: MSAA', 'msaa', !!s.msaa, 'Nur auf „Hoch“: schärfere Kanten als das Standardverfahren (FXAA), kostet aber deutlich mehr Leistung.'),
        toggle('Umgebungsverdeckung', 'ambientOcclusion', s.ambientOcclusion !== false, 'Nur auf „Hoch“: weiche Schatten in Ecken, unter Dächern, Möbeln und Figuren – gibt dem Bild Tiefe.'),
        frameLimit(s),
        ...(ctx.isInGame() || !api.runBenchmarkReport ? [] : [benchRow()]),
        slider('Sichtfeld', 'fov', 50, 90, 1, s.fov, (v) => `${Math.round(v)}°`),
      ),
      h(
        'section',
        { class: 'set__sec parch' },
        h('h3', { class: 'set__h', html: `${glyph('hand', 16)}<span>Steuerung</span>` }),
        slider('Mausempfindlichkeit', 'mouseSensitivity', 0.25, 3, 0.05, s.mouseSensitivity, (v) => `${fmtDec(v, 2)}×`),
        toggle('Maus-Y invertieren', 'invertY', s.invertY, 'Kamera nach oben schauen, wenn die Maus nach unten bewegt wird'),
        toggle('Pause bei Fensterwechsel', 'pauseOnBlur', s.pauseOnBlur !== false, 'Hält das Spiel an, sobald du in ein anderes Fenster oder einen anderen Tab wechselst.'),
        toggle('Rennen umschalten', 'runToggle', !!s.runToggle, 'Die Taste zum Rennen einmal drücken, noch einmal zum Gehen – statt sie gedrückt zu halten.'),
      ),
      keysSection(s),
      h(
        'section',
        { class: 'set__sec parch' },
        h('h3', { class: 'set__h', html: `${glyph('compass', 16)}<span>Anzeige</span>` }),
        uiScaleField(s),
        toggle('Tipps anzeigen', 'showHints', s.showHints !== false, 'Kurze Hinweise, wenn du etwas zum ersten Mal erlebst – etwa eine gesperrte Hürde oder eine Kreatur, die dich bemerkt.'),
        toggle('Blitze abschwächen', 'reduceFlashes', !!s.reduceFlashes, 'Gewitter hellen das Bild nur noch schwach auf – für lichtempfindliche Augen. Der Donner bleibt.'),
        toggle('Kompass anzeigen', 'showCompass', s.showCompass),
        toggle('Übersichtskarte anzeigen', 'showMinimap', s.showMinimap !== false, 'Runde Karte der Umgebung oben rechts: Blickrichtung oben, die Raute zeigt das Ziel des verfolgten Auftrags.'),
        toggle('FPS anzeigen', 'showFps', s.showFps, 'Bilder pro Sekunde in der Ecke anzeigen'),
      ),
    );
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
