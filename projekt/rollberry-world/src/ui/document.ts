/**
 * Lesbares (Schild, Aushang, Buch, Steintafel, Brief): ein helles Blatt mit dem Text, sonst nichts.
 */
import type { Layer, UICtx } from './ctx';
import { button, h, paragraphs } from './dom';

export type DocKind = 'sign' | 'board' | 'book' | 'tablet' | 'letter';

const KIND_LABEL: Record<DocKind, string> = {
  sign: 'Schild',
  board: 'Aushang',
  book: 'Buch',
  tablet: 'Steintafel',
  letter: 'Brief',
};

export function createDocument(ctx: UICtx, title: string, text: string, kind: DocKind): Layer {
  const k: DocKind = KIND_LABEL[kind] ? kind : 'book';
  const body = h('div', { class: 'doc__text' });
  const paras = paragraphs(text);
  if (!paras.length) paras.push('…');
  for (const p of paras) {
    const el = h('p');
    // einzelne Zeilenumbrüche erhalten
    p.split('\n').forEach((line, j) => {
      if (j > 0) el.appendChild(h('br'));
      el.appendChild(document.createTextNode(line));
    });
    body.appendChild(el);
  }
  const sheet = h('article', { class: `doc__sheet doc__sheet--${k}`, role: 'document', 'aria-label': title }, h('div', { class: 'doc__kind', text: KIND_LABEL[k] }), h('h2', { class: 'doc__title', text: title }), body);
  const el = h('div', { class: 'ui-win ui-win--document' }, h('div', { class: 'doc__wrap' }, sheet, button('Schließen', () => layer.requestClose(), { key: 'Esc', variant: 'ghost' })));
  el.addEventListener('click', (e) => {
    if (e.target === el) layer.requestClose();
  });

  const layer: Layer = {
    kind: 'document',
    id: 'document',
    el,
    onKey: (e) => {
      if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
        if (!e.repeat) layer.requestClose();
        return true;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        body.scrollBy({ top: e.key === 'ArrowDown' ? 70 : -70 });
        return true;
      }
      return false;
    },
    requestClose: () => {
      ctx.removeLayer(layer);
      try {
        ctx.api.closeDocument();
      } catch (err) {
        console.warn(err);
      }
    },
  };
  return layer;
}
