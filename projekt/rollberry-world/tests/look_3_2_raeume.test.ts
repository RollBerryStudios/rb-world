import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ITEMS } from '../src/data/items';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { buildInterior, createMaterialLibrary } from '../src/engine/builders';
import { createItemModel } from '../src/engine/builders/itemModel';
import { planksTexture } from '../src/engine/builders/textures';
import { attachFadeDepth, FADE_ORDER, fadeDepthMaterial } from '../src/engine/character/fadeDepth';
import { SkySystem } from '../src/engine/nature/sky';
import { nearFade } from '../src/systems/hudLogic';
import { iconSvg, ICON_SHAPES } from '../src/ui/icons';
import { dungeonSight, parseDungeon } from '../src/world/dungeon';

/** Ausstattung 3.2: Gegenstandsmodelle, Symbole, Sichtlinien im Stollen, Licht der Räume, Ausblenden der Figur */

/** Leinwand-Ersatz: merkt sich die zuletzt geschriebenen Bildpunkte */
interface FakeCanvas { width: number; height: number; pixels: Uint8ClampedArray | null; getContext(): unknown }
beforeAll(() => {
  const create = (): FakeCanvas => {
    const c: FakeCanvas = {
      width: 0, height: 0, pixels: null,
      getContext: () => new Proxy({} as Record<string, unknown>, {
        get: (t, k: string) => {
          if (k in t) return t[k];
          if (k === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
          if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
          if (k === 'putImageData') return (im: { data: Uint8ClampedArray }) => { c.pixels = im.data; };
          if (/Gradient$/.test(k)) return () => ({ addColorStop: () => undefined });
          return () => undefined;
        },
        set: (t, k: string, v) => { t[k] = v; return true; },
      }),
    };
    return c;
  };
  (globalThis as unknown as { document?: unknown }).document ??= { createElement: create };
});

describe('Gegenstandsmodelle (3.2)', () => {
  it('jeder Gegenstand: endliche Punkte, brauchbare Normalen, handliche Größe, begrenzte Dreiecke', () => {
    for (const item of ITEMS) {
      const o = createItemModel(item), box = new THREE.Box3().setFromObject(o), size = box.getSize(new THREE.Vector3());
      let tris = 0;
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal');
        tris += (m.geometry.index?.count ?? p.count) / 3;
        expect((p.array as Float32Array).every(Number.isFinite), `${item.id}: Punkte`).toBe(true);
        for (let i = 0; i < n.count; i += 7) expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1), `${item.id}: Normale ${i}`).toBeLessThan(0.02);
      });
      expect(tris, `${item.id}: leer`).toBeGreaterThan(20);
      expect(tris, `${item.id}: zu fein`).toBeLessThan(20000);
      const long = Math.max(size.x, size.y, size.z);
      expect(long, `${item.id}: zu klein`).toBeGreaterThan(0.02);
      expect(long, `${item.id}: zu groß`).toBeLessThan(2.3); // Speer: 2,23 m
      expect(box.min.y, `${item.id}: unter dem Boden`).toBeGreaterThan(-0.06);
    }
  });
});

describe('Innenräume, Gruft und Stollen (3.2)', () => {
  it('jeder Raum: endliche Punkte, nichts ragt weit durch Boden, Wände oder Decke, Tür und Lichter vorhanden', () => {
    const mats = createMaterialLibrary('high');
    for (const area of EICHENFURT.areas) {
      const def = area.interior;
      if (!def) continue;
      const built = buildInterior(EICHENFURT, area.id, mats), box = new THREE.Box3(), v = new THREE.Vector3();
      let verts = 0;
      built.root.updateMatrixWorld(true);
      built.root.traverse((o) => {
        const m = o as THREE.Mesh, p = m.isMesh ? m.geometry.getAttribute('position') : null;
        if (!p) return;
        let n = p.count;
        if (m.geometry.index) {
          const idx = m.geometry.index.array;
          n = 0;
          for (let i = 0; i < idx.length; i++) if (idx[i] >= n) n = idx[i] + 1;
        }
        verts += n;
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
          if (!Number.isFinite(v.x + v.y + v.z)) throw new Error(`${area.id}: ${m.name} Punkt ${i}`);
          box.expandByPoint(v);
        }
      });
      const [W, D] = def.dungeon ? [parseDungeon(def.dungeon).width, parseDungeon(def.dungeon).depth] : def.size;
      expect(verts, area.id).toBeGreaterThan(3000);
      expect(box.max.x, `${area.id}: Osten`).toBeLessThan(W / 2 + 3.5);
      expect(box.min.x, `${area.id}: Westen`).toBeGreaterThan(-W / 2 - 3.5);
      expect(box.max.z, `${area.id}: Süden`).toBeLessThan(D / 2 + (area.id === 'eichenfurt.crypt' ? 7 : 3.5)); // Gruft: Treppe hinauf zur Ruine
      expect(box.min.z, `${area.id}: Norden`).toBeGreaterThan(-D / 2 - 3.5);
      expect(built.lights.length, `${area.id}: Lichter`).toBeGreaterThan(0);
      expect(built.colliders.length, `${area.id}: Kollision`).toBeGreaterThan(3);
      built.dispose?.();
    }
  }, 120_000);
});

describe('Symbole (3.2)', () => {
  it('jede Form zeichnet etwas Eigenes, ohne fehlerhafte Zahlen', () => {
    const seen = new Map<string, string>();
    for (const shape of ICON_SHAPES) {
      const svg = iconSvg({ shape, color: '#a87848', accent: '#d8b860' }, 48);
      expect(svg, shape).not.toMatch(/NaN|undefined|Infinity/);
      const body = svg.replace(/id="[^"]*"|url\([^)]*\)|#ic[^"')]*/g, '');
      expect(seen.get(body), `${shape} sieht aus wie ${seen.get(body)}`).toBeUndefined();
      seen.set(body, shape);
    }
  });
  it('keine zwei Gegenstände teilen Form und Farben', () => {
    const seen = new Map<string, string>();
    for (const i of ITEMS) {
      if (i.id === 'amulet_star_bound') continue; // dasselbe Amulett, nur an die Figur gebunden
      expect(ICON_SHAPES, i.id).toContain(i.icon.shape);
      const key = `${i.icon.shape}|${i.icon.color}|${i.icon.accent ?? ''}`;
      expect(seen.get(key), `${i.id} = ${seen.get(key)}`).toBeUndefined();
      seen.set(key, i.id);
    }
  });
});

describe('Sichtlinien im Stollen (3.2)', () => {
  const layout = EICHENFURT.areas.find((a) => a.id === 'eichenfurt.mine')!.interior!.dungeon!;
  const grid = parseDungeon(layout), out = new Uint8Array(grid.cols * grid.rows);
  const open: [number, number][] = [];
  for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) if (grid.kind(c, r) !== 'rock') open.push([c, r]);
  const at = (c: number, r: number): [number, number] => [(c + 0.5) * layout.cell - grid.width / 2, (r + 0.5) * layout.cell - grid.depth / 2];

  it('die eigene Zelle samt Nachbarn ist immer sichtbar, ein guter Teil des Stollens nicht', () => {
    let sum = 0;
    for (const [c, r] of open) {
      const [x, z] = at(c, r);
      expect(dungeonSight(grid, x, z, out)).toBe(true);
      for (let j = Math.max(0, r - 1); j <= Math.min(grid.rows - 1, r + 1); j++) for (let i = Math.max(0, c - 1); i <= Math.min(grid.cols - 1, c + 1); i++) expect(out[j * grid.cols + i]).toBe(1);
      sum += open.filter(([a, b]) => out[b * grid.cols + a]).length / open.length;
    }
    expect(sum / open.length).toBeLessThan(0.75);
  });
  it('was auf gerader Linie frei liegt, wird nie weggelassen', () => {
    const clear = (a: [number, number], b: [number, number]): boolean => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 24);
      for (let k = 0; k <= n; k++) if (grid.kind(Math.floor(a[0] + 0.5 + ((b[0] - a[0]) * k) / n), Math.floor(a[1] + 0.5 + ((b[1] - a[1]) * k) / n)) === 'rock') return false;
      return true;
    };
    for (let q = 0; q < open.length; q += 5) {
      const a = open[q];
      dungeonSight(grid, ...at(...a), out);
      for (const b of open) if ((a[0] !== b[0] || a[1] !== b[1]) && clear(a, b)) expect(out[b[1] * grid.cols + b[0]], `${a} → ${b}`).toBe(1);
    }
  });
  it('steckt die Kamera im Fels, gibt es keine Aussage (alles wird gezeichnet)', () => {
    expect(dungeonSight(grid, 1e4, 1e4, out)).toBe(false);
  });
});

describe('Dielen (3.2)', () => {
  it('Kachelrand fällt nicht auf: Farbton springt nicht quer durch den Raum', () => {
    const c = planksTexture().map.image as unknown as FakeCanvas, S = Math.sqrt(c.pixels!.length / 4), n = 6, bw = S / n;
    for (let k = 0; k < n; k++) {
      const row = (y0: number): number => {
        let s = 0, q = 0;
        for (let y = y0; y < y0 + 6; y++) for (let x = Math.ceil(k * bw + 8); x < (k + 1) * bw - 8; x++) { s += c.pixels![(y * S + x) * 4 + 1]; q++; }
        return s / q;
      };
      // knapp neben dem Rand messen: Bei Bohle 4 liegt dort eine Stoßfuge mit Nägeln (bis 14 Bildpunkte)
      expect(Math.abs(row(17) / row(S - 20) - 1), `Bohle ${k}`).toBeLessThan(0.07);
    }
  });
});

describe('Licht der Räume (3.2)', () => {
  const sky = (): SkySystem => new SkySystem(new THREE.Scene(), { toneMappingExposure: 1, shadowMap: {}, capabilities: { isWebGL2: true } } as unknown as THREE.WebGLRenderer);
  const cam = new THREE.PerspectiveCamera(), zero = new THREE.Vector3();

  it('Räume folgen der Uhrzeit, unter Tage nicht; draußen wirft die Sonne wieder Schatten', () => {
    const s = sky();
    s.update(720, 0, zero, cam);
    s.setInterior(true, 0x8a6a50, 1);
    s.update(720, 0, zero, cam);
    const day = s.hemi.intensity, key = s.sun.intensity;
    expect(s.sun.shadow.intensity).toBe(0);
    s.update(1380, 0, zero, cam);
    expect(s.hemi.intensity).toBeLessThan(day);
    expect(s.sun.intensity).toBeLessThan(key);
    s.setInterior(true, 0x404a6a, 0);
    s.update(720, 0, zero, cam);
    const h = s.hemi.intensity;
    s.update(1380, 0, zero, cam);
    expect(s.hemi.intensity).toBe(h);
    s.setInterior(false);
    s.update(720, 0, zero, cam);
    expect(s.sun.shadow.intensity).toBe(1);
    expect(s.sun.intensity).toBeGreaterThan(1.5);
  });
});

describe('Ausblenden der Spielfigur (3.2)', () => {
  it('Tiefen-Vorlauf teilt Geometrie und Skelett, schreibt keine Farbe und liegt vor der Figur', () => {
    const bone = new THREE.Bone(), root = new THREE.Group(), geo = new THREE.BoxGeometry();
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
    mesh.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
    root.add(mesh);
    const d = attachFadeDepth(mesh);
    expect(d.geometry).toBe(geo);
    expect(d.skeleton).toBe(mesh.skeleton);
    expect(d.parent).toBe(root);
    expect(d.visible).toBe(false);
    expect(d.renderOrder).toBeLessThan(FADE_ORDER);
    expect(fadeDepthMaterial().colorWrite).toBe(false);
    expect(fadeDepthMaterial().depthWrite).toBe(true);
  });
  it('Deckkraft wächst stetig mit dem Abstand', () => {
    let last = 0;
    for (let d = 0.75; d < 2; d += 0.05) {
      const k = nearFade(d, true);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
    expect(last).toBe(1);
  });
});
