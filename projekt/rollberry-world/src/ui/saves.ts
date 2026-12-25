/**
 * Spielstände: Speicherplätze anzeigen, speichern, laden, löschen, exportieren, importieren.
 * Hauptmenü: nur Laden + Import; im Spiel: Speichern, Laden, Löschen, Export, Import.
 */
import type { SlotId } from '../systems/save';
import type { Layer, UICtx } from './ctx';
import { button, esc, fmtDate, fmtDayTime, fmtPlayTime, glyph, h } from './dom';
import { createWindow } from './modal';

export function createSaves(ctx: UICtx): Layer {
  const api = ctx.api;
  let busy = false;
  const win = createWindow({ title: 'Spielstände', cls: 'saves', icon: 'save', onClose: () => layer.requestClose() });
  const errorBox = h('div', { class: 'sav__error', role: 'alert' });
  const list = h('div', { class: 'sav__list' });
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sav__file', 'aria-hidden': 'true', tabindex: '-1' });
  const exportBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('download', 15)}<span>Exportieren</span>` }), () => doExport(), { tip: 'Den aktuellen Spielstand als Datei herunterladen' });
  const importBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('upload', 15)}<span>Importieren</span>` }), () => fileInput.click(), { tip: 'Einen exportierten Spielstand aus einer Datei laden' });
  const top = h('div', { class: 'sav__top' }, h('p', { class: 'sav__intro' }), h('div', { class: 'sav__topbtns' }, exportBtn, importBtn));
  win.body.append(top, errorBox, list, fileInput);

  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) void doImport(f);
  });

  const inGame = () => ctx.isInGame();

  function showError(text: string): void {
    errorBox.innerHTML = `${glyph('warn', 18)}<div><b>Fehler</b><span></span></div>`;
    (errorBox.querySelector('span') as HTMLElement).textContent = text;
    errorBox.classList.add('is-visible');
    ctx.sound('ui_error');
    win.status.show(text, 'bad', 8000);
  }

  function clearError(): void {
    errorBox.classList.remove('is-visible');
  }

  function setBusy(b: boolean): void {
    busy = b;
    for (const btn of Array.from(win.body.querySelectorAll('button'))) (btn as HTMLButtonElement).disabled = b || (btn as HTMLButtonElement).dataset.locked === '1';
    win.frame.classList.toggle('is-busy', b);
  }

  async function doSave(id: SlotId, label: string, occupied: boolean): Promise<void> {
    if (busy) return;
    clearError();
    if (occupied) {
      const i = await ctx.confirm('Spielstand überschreiben', `„${label}“ enthält bereits einen Spielstand. Soll er überschrieben werden?`, ['Überschreiben', 'Abbrechen'], { danger: 0 });
      if (i !== 0 || !ctx.hasLayer(layer)) return;
    }
    const r = api.saveTo(id);
    if (r.ok) {
      ctx.sound('save');
      win.status.show(r.message ?? `Gespeichert: ${label}.`, 'ok');
    } else showError(r.reason);
    render();
  }

  async function doLoad(id: SlotId, label: string): Promise<void> {
    if (busy) return;
    clearError();
    if (inGame()) {
      const i = await ctx.confirm('Spielstand laden', `„${label}“ laden? Fortschritt seit dem letzten Speichern geht verloren.`, ['Laden', 'Abbrechen']);
      if (i !== 0 || !ctx.hasLayer(layer)) return;
    }
    setBusy(true);
    win.status.show('Spielstand wird geladen …', 'info', 0);
    try {
      const r = await api.loadFrom(id);
      if (!r.ok) showError(r.reason);
      else win.status.show(r.message ?? 'Spielstand geladen.', 'ok');
    } catch (err) {
      showError(`Laden fehlgeschlagen: ${String((err as Error)?.message ?? err)}`);
    } finally {
      if (ctx.hasLayer(layer)) {
        setBusy(false);
        render();
      }
    }
  }

  async function doDelete(id: SlotId, label: string): Promise<void> {
    if (busy) return;
    clearError();
    const i = await ctx.confirm('Spielstand löschen', `„${label}“ wirklich löschen? Das kann nicht rückgängig gemacht werden.`, ['Löschen', 'Abbrechen'], { danger: 0 });
    if (i !== 0 || !ctx.hasLayer(layer)) return;
    try {
      api.deleteSave(id);
      ctx.sound('ui_click');
      win.status.show(`„${label}“ wurde gelöscht.`, 'ok');
    } catch (err) {
      showError(String((err as Error)?.message ?? err));
    }
    render();
  }

  function doExport(): void {
    if (busy) return;
    clearError();
    let data: { filename: string; content: string } | null = null;
    try {
      data = api.exportSave();
    } catch (err) {
      showError(`Export fehlgeschlagen: ${String((err as Error)?.message ?? err)}`);
      return;
    }
    if (!data) {
      showError('Es gibt keinen laufenden Spielstand, der exportiert werden könnte.');
      return;
    }
    const blob = new Blob([data.content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: data.filename || 'eichenfurt-spielstand.json' });
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    ctx.sound('save');
    win.status.show(`Exportiert als „${data.filename}“.`, 'ok');
  }

  async function doImport(file: File): Promise<void> {
    if (busy) return;
    clearError();
    if (inGame()) {
      const i = await ctx.confirm('Spielstand importieren', `„${file.name}“ importieren und sofort laden? Fortschritt seit dem letzten Speichern geht verloren.`, ['Importieren', 'Abbrechen']);
      if (i !== 0 || !ctx.hasLayer(layer)) return;
    }
    setBusy(true);
    win.status.show('Spielstand wird importiert …', 'info', 0);
    try {
      const text = await file.text();
      const r = await api.importSave(text);
      if (!r.ok) showError(`Import von „${file.name}“ fehlgeschlagen: ${r.reason}`);
      else win.status.show(r.message ?? 'Spielstand importiert.', 'ok');
    } catch (err) {
      showError(`Die Datei konnte nicht gelesen werden: ${String((err as Error)?.message ?? err)}`);
    } finally {
      if (ctx.hasLayer(layer)) {
        setBusy(false);
        render();
      }
    }
  }

  function render(): void {
    const game = inGame();
    win.setTitle('Spielstände', game ? 'Speichern und Laden' : 'Spielstand laden');
    (top.querySelector('.sav__intro') as HTMLElement).textContent = game
      ? 'Wähle einen Speicherplatz zum Speichern oder Laden. Exportierte Spielstände kannst du sichern oder auf ein anderes Gerät übertragen.'
      : 'Wähle einen Spielstand zum Laden oder importiere eine exportierte Spielstandsdatei.';
    exportBtn.style.display = game ? '' : 'none';
    let slots: ReturnType<typeof api.listSaves> = [];
    try {
      slots = api.listSaves();
    } catch (err) {
      showError(`Spielstände konnten nicht gelesen werden: ${String((err as Error)?.message ?? err)}`);
    }
    list.replaceChildren();
    for (const s of slots) {
      const occupied = !!s.meta || !!s.error;
      const cls = `sav__slot${!occupied ? ' is-empty' : ''}${s.error ? ' is-broken' : ''}${s.id === 'auto' || s.id === 'quick' ? ' is-special' : ''}`;
      const card = h('div', { class: cls, 'data-slot': s.id });
      const badge = s.id === 'auto' ? 'Automatisch' : s.id === 'quick' ? 'F5 / F9' : '';
      card.appendChild(h('div', { class: 'sav__slothead' }, h('span', { class: 'sav__label', text: s.label }), badge ? h('span', { class: 'sav__badge', text: badge }) : null));
      const info = h('div', { class: 'sav__info' });
      if (s.meta) {
        const m = s.meta;
        // Fortschritt auf einen Blick: Stufe und erledigte Aufträge (ältere Stände ohne Angabe)
        const prog = [m.level ? `Stufe ${m.level}` : '', m.questsTotal ? `Aufträge ${m.questsDone ?? 0}/${m.questsTotal}` : ''].filter(Boolean).join(' · ');
        info.innerHTML = `<div class="sav__name">${esc(m.name)}<span class="sav__race">${esc(m.raceName || m.race)}</span></div>
          <div class="sav__meta"><span>${glyph('pin', 13)}${esc(m.location || 'Unbekannter Ort')}</span><span>${glyph('sun', 13)}${esc(fmtDayTime(m.day, m.minute))}</span><span>${glyph('hourglass', 13)}${esc(fmtPlayTime(m.playTime))}</span></div>${prog ? `<div class="sav__prog">${glyph('scroll', 13)}<span>${esc(prog)}</span></div>` : ''}`;
        if (s.thumb) {
          card.classList.add('has-thumb');
          card.appendChild(h('img', { class: 'sav__thumb', src: s.thumb, alt: '', draggable: 'false' }));
        }
      } else if (!s.error) info.innerHTML = '<div class="sav__emptytext">Leerer Speicherplatz</div>';
      if (s.error) info.appendChild(h('div', { class: 'sav__broken', html: `${glyph('warn', 14)}<span>${esc(s.error)}</span>` }));
      card.appendChild(info);
      const acts = h('div', { class: 'sav__actions' });
      if (game) {
        const locked = s.id === 'auto';
        const b = button(h('span', { class: 'ui-btn__label', html: `${glyph('save', 14)}<span>Speichern</span>` }), () => void doSave(s.id, s.label, occupied), { variant: 'small', tip: locked ? 'Dieser Platz wird automatisch beschrieben.' : occupied ? 'Diesen Spielstand überschreiben' : 'Hier speichern', disabled: locked });
        if (locked) b.dataset.locked = '1';
        acts.appendChild(b);
      }
      const canLoad = !!s.meta && !s.error;
      const lb = button(h('span', { class: 'ui-btn__label', html: `${glyph('load', 14)}<span>Laden</span>` }), () => void doLoad(s.id, s.label), { variant: canLoad ? 'small primary' : 'small', disabled: !canLoad, tip: canLoad ? 'Diesen Spielstand laden' : s.error ? 'Beschädigter Spielstand – kann nicht geladen werden' : 'Leerer Speicherplatz' });
      if (!canLoad) lb.dataset.locked = '1';
      acts.appendChild(lb);
      if (occupied) acts.appendChild(button(h('span', { class: 'ui-btn__label', html: `${glyph('trash', 14)}<span>Löschen</span>` }), () => void doDelete(s.id, s.label), { variant: 'small danger', tip: 'Spielstand löschen' }));
      const bottom = h('div', { class: 'sav__bottom' }, acts);
      if (s.meta?.savedAt) bottom.appendChild(h('div', { class: 'sav__date', text: fmtDate(s.meta.savedAt), tip: 'Gespeichert am' }));
      card.appendChild(bottom);
      list.appendChild(card);
    }
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'saves',
    el: win.el,
    refresh: () => {
      if (!busy) render();
    },
    requestClose: () => {
      if (busy) return;
      ctx.removeLayer(layer);
    },
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
