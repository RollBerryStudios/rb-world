/**
 * Lesbares: Buch, Brief, Aushang (Pergament), Steintafel, Holzschild.
 */
import type { Layer, UICtx } from './ctx';
import { button, glyph, h, paragraphs } from './dom';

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
  paras.forEach((p, i) => {
    const el = h('p', { class: i === 0 && (k === 'book' || k === 'letter') ? 'doc__first' : '' });
    // einzelne Zeilenumbrüche erhalten
    p.split('\n').forEach((line, j) => {
      if (j > 0) el.appendChild(h('br'));
      el.appendChild(document.createTextNode(line));
    });
    body.appendChild(el);
  });
  const close = h('button', { class: 'doc__close', type: 'button', tip: 'Schließen (Esc)', html: glyph('close', 18), 'aria-label': 'Schließen' });
  close.addEventListener('click', () => layer.requestClose());
  const sheet = h(
    'article',
    { class: `doc__sheet doc__sheet--${k}`, role: 'document', 'aria-label': title },
    k === 'board' ? h('span', { class: 'doc__nail doc__nail--l' }) : null,
    k === 'board' ? h('span', { class: 'doc__nail doc__nail--r' }) : null,
    h('div', { class: 'doc__kind', text: KIND_LABEL[k] }),
    h('h2', { class: 'doc__title', text: title }),
    h('div', { class: `doc__orn doc__orn--${k}` }),
    body,
    k === 'letter' ? h('div', { class: 'doc__seal' }) : null,
    close,
  );
  const foot = h('div', { class: 'doc__foot' }, button('Schließen', () => layer.requestClose(), { key: 'Esc', variant: 'small' }));
  const el = h('div', { class: `ui-win ui-win--document doc doc--${k}` }, h('div', { class: 'doc__wrap' }, sheet, foot));

  const layer: Layer = {
    kind: 'document',
    id: 'document',
    el,
    onKey: (e) => {
      if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
        if (!e.repeat) layer.requestClose();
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
