/**
 * Karte (M): Kartenbild, Gebäude (betretbare hervorgehoben), entdeckte Orte, Questmarken, Spielerpfeil.
 * Mausrad zoomt (um den Mauszeiger), Ziehen verschiebt.
 */
import type { MapInfo } from './api';
import type { Layer, UICtx } from './ctx';
import { clamp, glyph, h, uiScale } from './dom';
import { createWindow } from './modal';

const FONT = "'Bricolage Grotesque', 'Segoe UI', sans-serif";

interface View {
  scale: number;
  cx: number;
  cz: number;
}

export function createMap(ctx: UICtx): Layer {
  const api = ctx.api;
  let info: MapInfo | null = null;
  let view: View = { scale: 1, cx: 0, cz: 0 };
  let fitScale = 1;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let dirty = true;
  let raf = 0;
  let lastPulse = 0;
  let hover: { kind: 'building' | 'quest' | 'loc'; idx: number } | null = null;
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let disposed = false;

  const win = createWindow({ title: 'Karte', cls: 'map', onClose: () => layer.requestClose(), nav: { ctx, active: 'map' }, noFoot: true });
  const canvas = h('canvas', { class: 'map__canvas' });
  const g = canvas.getContext('2d')!;
  const note = h('div', { class: 'map__note' });
  const zoomIn = h('button', { class: 'map__zbtn', type: 'button', tip: 'Heranzoomen (+)', html: glyph('plus', 16), 'aria-label': 'Heranzoomen' });
  const zoomOut = h('button', { class: 'map__zbtn', type: 'button', tip: 'Herauszoomen (−)', html: glyph('minus', 16), 'aria-label': 'Herauszoomen' });
  const center = h('button', { class: 'map__zbtn', type: 'button', tip: 'Auf mich zentrieren (Leertaste)', html: glyph('target', 16), 'aria-label': 'Zentrieren' });
  const fit = h('button', { class: 'map__zbtn', type: 'button', tip: 'Ganze Karte zeigen (0)', html: glyph('map', 16), 'aria-label': 'Ganze Karte' });
  const stage = h('div', { class: 'map__stage' }, canvas, h('div', { class: 'map__zoom' }, zoomIn, zoomOut, center, fit));
  const side = h('aside', { class: 'map__side' });
  win.body.appendChild(h('div', { class: 'map' }, stage, h('div', { class: 'map__info' }, note, side)));

  zoomIn.addEventListener('click', () => zoomAt(1.35, W / 2, H / 2));
  zoomOut.addEventListener('click', () => zoomAt(1 / 1.35, W / 2, H / 2));
  center.addEventListener('click', () => centerOnPlayer());
  fit.addEventListener('click', () => fitAll());

  function loadInfo(): void {
    try {
      info = api.mapInfo();
    } catch (err) {
      info = null;
      console.warn('Karte nicht verfügbar', err);
    }
    renderSide();
    renderNote();
    win.setGold(api.getState()?.inventory.gold ?? 0);
    dirty = true;
  }

  function renderNote(): void {
    if (info?.interior) {
      note.textContent = `Du bist in: ${info.interior.name}`;
      note.style.display = '';
    } else note.style.display = 'none';
  }

  /** Rechts: Ziele, entdeckte Orte (anklickbar) und eine kurze Zeichenerklärung */
  function renderSide(): void {
    side.replaceChildren();
    if (info) {
      const show = (x: number, z: number): void => {
        view.cx = x;
        view.cz = z;
        view.scale = Math.max(view.scale, fitScale * 2.2);
        clampView();
        dirty = true;
      };
      const place = (name: string, x: number, z: number, cls = ''): HTMLElement => {
        const b = h('button', { type: 'button', class: `lst__row ${cls}` }, h('span', { class: 'lst__main', text: name }));
        b.addEventListener('click', () => show(x, z));
        return b;
      };
      if (info.questMarkers.length) side.append(h('h4', { class: 'lst__head', text: 'Ziel' }), ...info.questMarkers.map((q) => place(q.label, q.x, q.z, 'is-goal')));
      const found = info.locations.filter((l) => l.discovered);
      side.append(h('h4', { class: 'lst__head', text: `Orte (${found.length} von ${info.locations.length} entdeckt)` }), ...found.map((l) => place(l.name, l.x, l.z)));
    }
    side.appendChild(
      h(
        'ul',
        { class: 'map__key' },
        h('li', {}, h('i', { class: 'map__sign map__sign--enter' }), 'Haus, das du betreten kannst'),
        h('li', {}, h('i', { class: 'map__sign map__sign--house' }), 'Übrige Häuser'),
      ),
    );
  }

  // ───────────── Ansicht ─────────────

  function playerPos(): { x: number; z: number } | null {
    if (!info) return null;
    if (info.player && !info.interior) return info.player;
    if (info.interior) return { x: info.interior.x, z: info.interior.z };
    return info.player;
  }

  function fitAll(): void {
    if (!info) return;
    view = { scale: fitScale, cx: 0, cz: 0 };
    dirty = true;
  }

  function centerOnPlayer(): void {
    const p = playerPos();
    if (!p) return;
    view.cx = p.x;
    view.cz = p.z;
    view.scale = Math.max(view.scale, fitScale * 2);
    clampView();
    dirty = true;
  }

  function clampView(): void {
    if (!info) return;
    view.scale = clamp(view.scale, fitScale * 0.9, fitScale * 8);
    const half = info.extent / 2;
    // kein leerer Rand: ist die Karte größer als die Fläche, bleibt die Fläche ganz auf der Karte
    const hx = W / 2 / view.scale;
    const hz = H / 2 / view.scale;
    view.cx = hx < half ? clamp(view.cx, -half + hx, half - hx) : 0;
    view.cz = hz < half ? clamp(view.cz, -half + hz, half - hz) : 0;
  }

  function zoomAt(f: number, sx: number, sy: number): void {
    if (!info) return;
    const wx = (sx - W / 2) / view.scale + view.cx;
    const wz = (sy - H / 2) / view.scale + view.cz;
    view.scale = clamp(view.scale * f, fitScale * 0.9, fitScale * 8);
    view.cx = wx - (sx - W / 2) / view.scale;
    view.cz = wz - (sy - H / 2) / view.scale;
    clampView();
    dirty = true;
  }

  const toScreen = (x: number, z: number): [number, number] => [(x - view.cx) * view.scale + W / 2, (z - view.cz) * view.scale + H / 2];

  /** Mausposition in Layout-Pixeln der Zeichenfläche (berücksichtigt CSS-zoom) */
  function local(e: { clientX: number; clientY: number }): [number, number] {
    const r = canvas.getBoundingClientRect();
    const k = uiScale(canvas);
    return [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
  }

  function resize(): void {
    const nw = Math.max(50, Math.floor(stage.clientWidth));
    const nh = Math.max(50, Math.floor(stage.clientHeight));
    dpr = Math.min(3, (window.devicePixelRatio || 1) * uiScale(stage));
    const first = W === 0;
    W = nw;
    H = nh;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    if (info) {
      const prevFit = fitScale;
      fitScale = Math.min(W, H) / info.extent;
      if (first) {
        view.scale = fitScale;
        const p = playerPos();
        if (p) {
          view.scale = fitScale * 1.6;
          view.cx = p.x;
          view.cz = p.z;
        }
      } else view.scale *= fitScale / (prevFit || fitScale);
      clampView();
    }
    dirty = true;
  }

  // ───────────── Zeichnen ─────────────

  function draw(t: number): void {
    if (!info) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#1b2430';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#f2efe8';
      g.font = `500 16px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('Keine Karte verfügbar.', W / 2, H / 2);
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t / 260);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#c9b48a';
    g.fillRect(0, 0, W, H);
    const half = info.extent / 2;
    const [x0, y0] = toScreen(-half, -half);
    const size = info.extent * view.scale;
    // gezeichnete Karte (engine/mapPainter.ts) – bringt Pergament und Rahmen selbst mit
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    try {
      g.drawImage(info.image, x0, y0, size, size);
    } catch {
      /* Bild noch nicht bereit */
    }

    // Gebäude
    info.buildings.forEach((b, i) => {
      const [sx, sy] = toScreen(b.x, b.z);
      g.save();
      g.translate(sx, sy);
      g.rotate(-b.rot);
      const w = b.w * view.scale;
      const d = b.d * view.scale;
      const isHover = hover?.kind === 'building' && hover.idx === i;
      // Häuser als Dächer von oben: betretbare mit rotem Ziegeldach, übrige schiefergrau; First als Tintenstrich
      if (b.enterable) {
        g.fillStyle = isHover ? '#d9785a' : '#b9573c';
        g.strokeStyle = isHover ? '#fff4c8' : '#3a2a1a';
        g.lineWidth = isHover ? 2.2 : 1.3;
      } else {
        g.fillStyle = isHover ? '#a39684' : '#877b6c';
        g.strokeStyle = '#3a2a1a';
        g.lineWidth = 1.1;
      }
      // Schatten nach Südosten
      g.save();
      g.fillStyle = 'rgba(50, 36, 18, 0.22)';
      g.fillRect(-w / 2 + 2, -d / 2 + 2, w, d);
      g.restore();
      g.fillRect(-w / 2, -d / 2, w, d);
      g.strokeRect(-w / 2, -d / 2, w, d);
      g.beginPath();
      if (w >= d) {
        g.moveTo(-w / 2, 0);
        g.lineTo(w / 2, 0);
      } else {
        g.moveTo(0, -d / 2);
        g.lineTo(0, d / 2);
      }
      g.strokeStyle = 'rgba(58, 42, 26, 0.55)';
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    });

    // Anlaufstellen immer beschriftet (Taverne, Laden, Schmiede …)
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lfs = clamp(10 + (view.scale / fitScale) * 0.9, 11, 15);
    g.font = `600 ${lfs.toFixed(0)}px ${FONT}`;
    for (const b of info.buildings) {
      if (!b.label) continue;
      const [sx, sy] = toScreen(b.x, b.z);
      const tw = g.measureText(b.label).width + 14;
      const th = lfs + 6;
      g.fillStyle = 'rgba(27, 36, 48, 0.9)';
      g.beginPath();
      g.roundRect(sx - tw / 2, sy - th / 2, tw, th, 4);
      g.fill();
      g.fillStyle = '#f2efe8';
      g.fillText(b.label, sx, sy + 0.5);
    }

    // Innenraum-Markierung
    if (info.interior) {
      const [sx, sy] = toScreen(info.interior.x, info.interior.z);
      g.beginPath();
      g.arc(sx, sy, 12 + pulse * 6, 0, Math.PI * 2);
      g.strokeStyle = `rgba(255, 244, 200, ${0.5 + pulse * 0.4})`;
      g.lineWidth = 2.5;
      g.stroke();
    }

    // Orte
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fs = clamp(11 + view.scale / fitScale * 1.2, 12, 18);
    g.font = `600 ${fs.toFixed(0)}px ${FONT}`;
    for (const l of info.locations) {
      if (!l.discovered) continue;
      const [sx, sy] = toScreen(l.x, l.z);
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(244, 232, 204, 0.9)';
      g.strokeText(l.name, sx, sy);
      g.fillStyle = '#1b2430';
      g.fillText(l.name, sx, sy);
    }

    // Ziele des verfolgten Auftrags: Raute wie auf der Übersichtskarte
    info.questMarkers.forEach((q, i) => {
      const [sx, sy] = toScreen(q.x, q.z);
      const r = 10 + pulse * 2;
      g.beginPath();
      g.moveTo(sx, sy - r);
      g.lineTo(sx + r, sy);
      g.lineTo(sx, sy + r);
      g.lineTo(sx - r, sy);
      g.closePath();
      g.fillStyle = hover?.kind === 'quest' && hover.idx === i ? '#ffdc97' : '#ffc65c';
      g.strokeStyle = '#1b2430';
      g.lineWidth = 2.5;
      g.fill();
      g.stroke();
    });

    // Spieler
    const p = info.interior ? null : info.player;
    if (p) {
      const [sx, sy] = toScreen(p.x, p.z);
      g.save();
      g.translate(sx, sy);
      g.rotate(-p.yaw);
      g.beginPath();
      g.moveTo(0, 13);
      g.lineTo(8.5, -8);
      g.lineTo(0, -3.5);
      g.lineTo(-8.5, -8);
      g.closePath();
      g.fillStyle = '#f2efe8';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = '#1b2430';
      g.lineJoin = 'round';
      g.stroke();
      g.restore();
    }

  }

  function loop(t: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (!dirty && t - lastPulse < 66) return;
    lastPulse = t;
    dirty = false;
    if (W > 0) draw(t);
  }

  // ───────────── Interaktion ─────────────

  function hitTest(sx: number, sy: number): typeof hover {
    if (!info) return null;
    for (let i = info.questMarkers.length - 1; i >= 0; i--) {
      const [x, y] = toScreen(info.questMarkers[i].x, info.questMarkers[i].z);
      if (Math.hypot(sx - x, sy - y) < 13) return { kind: 'quest', idx: i };
    }
    const wx = (sx - W / 2) / view.scale + view.cx;
    const wz = (sy - H / 2) / view.scale + view.cz;
    for (let i = info.buildings.length - 1; i >= 0; i--) {
      const b = info.buildings[i];
      const dx = wx - b.x;
      const dz = wz - b.z;
      // in lokale Koordinaten zurückdrehen (lokal X = (cos r, −sin r), lokal Z = (sin r, cos r))
      const lx = dx * Math.cos(b.rot) - dz * Math.sin(b.rot);
      const lz = dx * Math.sin(b.rot) + dz * Math.cos(b.rot);
      const pad = 3 / view.scale;
      if (Math.abs(lx) <= b.w / 2 + pad && Math.abs(lz) <= b.d / 2 + pad) return { kind: 'building', idx: i };
    }
    return null;
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [lx, ly] = local(e);
    zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, lx, ly);
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
    canvas.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      const k = uiScale(canvas);
      const dx = (e.clientX - drag.x) / k;
      const dy = (e.clientY - drag.y) / k;
      if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      view.cx -= dx / view.scale;
      view.cz -= dy / view.scale;
      clampView();
      dirty = true;
      ctx.tooltip.hide();
      return;
    }
    const [lx, ly] = local(e);
    const hv = hitTest(lx, ly);
    if (JSON.stringify(hv) !== JSON.stringify(hover)) {
      hover = hv;
      dirty = true;
    }
    if (hv && info) {
      let text = '';
      if (hv.kind === 'building') {
        const b = info.buildings[hv.idx];
        text = b.enterable ? `${b.name} (betretbar)` : b.name;
      } else if (hv.kind === 'quest') text = `Questziel: ${info.questMarkers[hv.idx].label}`;
      ctx.tooltip.showAt(text, e.clientX, e.clientY);
      canvas.style.cursor = 'pointer';
    } else {
      ctx.tooltip.hide();
      canvas.style.cursor = '';
    }
  });
  const endDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    canvas.classList.remove('is-dragging');
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    if (hover) {
      hover = null;
      dirty = true;
    }
    ctx.tooltip.hide();
  });

  const ro = new ResizeObserver(() => resize());

  const layer: Layer = {
    kind: 'panel',
    id: 'map',
    el: win.el,
    refresh: () => {
      loadInfo();
    },
    onKey: (e) => {
      if (e.key === '+' || e.key === '=') {
        zoomAt(1.35, W / 2, H / 2);
        return true;
      }
      if (e.key === '-') {
        zoomAt(1 / 1.35, W / 2, H / 2);
        return true;
      }
      if (e.key === '0') {
        fitAll();
        return true;
      }
      if (e.key === ' ') {
        centerOnPlayer();
        return true;
      }
      const pan = 60 / view.scale;
      if (e.key === 'ArrowLeft') view.cx -= pan;
      else if (e.key === 'ArrowRight') view.cx += pan;
      else if (e.key === 'ArrowUp') view.cz -= pan;
      else if (e.key === 'ArrowDown') view.cz += pan;
      else return false;
      clampView();
      dirty = true;
      return true;
    },
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      ctx.tooltip.hide();
      win.status.dispose();
    },
  };

  loadInfo();
  requestAnimationFrame(() => {
    if (disposed) return;
    ro.observe(stage);
    resize();
    raf = requestAnimationFrame(loop);
  });
  return layer;
}
