/**
 * Spielstände: Speicherplätze anzeigen, speichern, laden, löschen, exportieren, importieren.
 * Hauptmenü: nur Laden + Import; im Spiel: Speichern, Laden, Löschen, Export, Import.
 */
import type { SlotId } from '../systems/save';
import type { Layer, UICtx } from './ctx';
import { button, fmtDate, fmtDayTime, fmtPlayTime, h } from './dom';
import { createWindow } from './modal';

export function createSaves(ctx: UICtx): Layer {
  const api = ctx.api;
  let busy = false;
  const win = createWindow({ title: 'Spielstände', cls: 'saves', onClose: () => layer.requestClose() });
  const list = h('div', { class: 'sav__list' });
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sav__file', 'aria-hidden': 'true', tabindex: '-1' });
  const exportBtn = button('Exportieren', () => doExport(), { variant: 'ghost', tip: 'Den aktuellen Spielstand als Datei herunterladen' });
  const importBtn = button('Importieren', () => fileInput.click(), { variant: 'ghost', tip: 'Einen exportierten Spielstand aus einer Datei laden' });
  win.body.append(list, fileInput);
  win.actions.append(exportBtn, importBtn);

  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) void doImport(f);
  });

  const inGame = () => ctx.isInGame();

  function showError(text: string): void {
    ctx.sound('ui_error');
    win.status.show(text, 'bad', 8000);
  }

  function setBusy(b: boolean): void {
    busy = b;
    for (const btn of Array.from(win.frame.querySelectorAll('.sav__list button, .ui-win__foot button'))) (btn as HTMLButtonElement).disabled = b || (btn as HTMLButtonElement).dataset.locked === '1';
    win.frame.classList.toggle('is-busy', b);
  }

  async function doSave(id: SlotId, label: string, occupied: boolean): Promise<void> {
    if (busy) return;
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
      const canLoad = !!s.meta && !s.error;
      const m = s.meta;
      // Zweite Zeile: wer und wo; dritte: Spielzeit und wann gespeichert
      const lines: string[] = [];
      if (m) {
        lines.push([m.name, m.level ? `Stufe ${m.level}` : '', m.location || 'Unbekannter Ort', fmtDayTime(m.day, m.minute)].filter(Boolean).join(', '));
        lines.push([m.savedAt ? `Gespeichert ${fmtDate(m.savedAt)}` : '', `Spielzeit ${fmtPlayTime(m.playTime)}`].filter(Boolean).join(', '));
      } else if (!s.error) lines.push('Leer');
      const hint = s.id === 'auto' ? 'wird automatisch beschrieben' : s.id === 'quick' ? 'F5 speichert, F9 lädt' : '';
      const acts = h('div', { class: 'sav__actions' });
      if (game && s.id !== 'auto') acts.appendChild(button('Speichern', () => void doSave(s.id, s.label, occupied), { variant: 'small', tip: occupied ? 'Diesen Spielstand überschreiben' : undefined }));
      if (canLoad) acts.appendChild(button('Laden', () => void doLoad(s.id, s.label), { variant: 'small primary' }));
      if (occupied) acts.appendChild(button('Löschen', () => void doDelete(s.id, s.label), { variant: 'small ghost' }));
      list.appendChild(
        h(
          'div',
          { class: `sav__slot${occupied ? '' : ' is-empty'}`, 'data-slot': s.id },
          s.thumb ? h('img', { class: 'sav__thumb', src: s.thumb, alt: '', draggable: 'false' }) : h('div', { class: 'sav__thumb' }),
          h('div', { class: 'sav__info' }, h('div', { class: 'sav__label' }, s.label, hint ? h('span', { class: 'sav__hint', text: hint }) : null), lines.map((t) => h('div', { class: 'sav__line', text: t })), s.error ? h('div', { class: 'sav__broken', text: s.error }) : null),
          acts,
        ),
      );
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
