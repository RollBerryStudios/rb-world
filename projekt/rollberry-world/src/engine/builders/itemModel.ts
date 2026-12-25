import * as THREE from 'three';
import type { ItemDef } from '../../data/types';
import { GeometrySink } from './sink';
import { Kit, GEO, lp, rockGeo, shade, mix } from './b2_kit';

/**
 * Teil B2 – kleine, gut erkennbare Weltmodelle für Gegenstände (Aufsammelobjekte, abgelegte Gegenstände).
 * Ursprung = Unterseite (liegt auf dem Boden), Größe ≈ 0.15–0.5 m. Jedes Modell besteht aus 1–3 Meshes
 * (Vertex-Farben je Material zusammengeführt). Prototypen werden je Gegenstand gecacht; jeder Aufruf
 * liefert eine Kopie (geteilte Geometrie & Materialien).
 */

const IM = {
  vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.6 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  /** Mondkraut-Blüten: leuchten nachts schwach bläulich (siehe updateItemMaterials) */
  moon: new THREE.MeshStandardMaterial({ color: '#b8d8ff', emissive: new THREE.Color('#5a9cff'), emissiveIntensity: 0.3, roughness: 0.5 }),
  /** Sternenamulett-Stein */
  star: new THREE.MeshStandardMaterial({ color: '#9ac8ff', emissive: new THREE.Color('#4a90ff'), emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1 }),
  /** Laternenglas (Gegenstand) */
  lantern: new THREE.MeshStandardMaterial({ color: '#fff0c0', emissive: new THREE.Color('#ffb850'), emissiveIntensity: 0.25, roughness: 0.3 }),
};

/** Für Spiel/Builder: Mondkraut leuchtet nachts, Sternenstein pulsiert. */
export function updateItemMaterials(nightFactor: number, time: number): void {
  IM.moon.emissiveIntensity = 0.22 + nightFactor * 1.5 + 0.12 * Math.sin(time * 1.7) * nightFactor;
  IM.star.emissiveIntensity = 1.2 + 0.5 * Math.sin(time * 2.2);
}

export const itemMaterials = IM;

const protoCache = new Map<string, THREE.Object3D>();

export function createItemModel(item: ItemDef): THREE.Object3D {
  let proto = protoCache.get(item.id);
  if (!proto) {
    proto = buildItem(item);
    protoCache.set(item.id, proto);
  }
  const o = proto.clone();
  o.name = `item:${item.id}`;
  o.userData.itemId = item.id;
  return o;
}

function kindOf(item: ItemDef): string {
  const wm = item.worldModel;
  const shape = item.icon.shape;
  if (wm) {
    switch (wm) {
      case 'generic':
        return `g:${shape}`;
      case 'crate':
        return shape === 'barrel' ? 'barrel' : 'crate';
      case 'pearl':
        return shape === 'gem' ? 'gem' : 'pearl';
      case 'letter':
        return shape === 'scroll' ? 'scroll' : 'letter';
      case 'ingot':
        return shape === 'fitting' ? 'fitting' : 'ingot';
      default:
        return wm;
    }
  }
  if (item.visual) {
    const k = item.visual.kind;
    switch (item.slot) {
      case 'mainHand':
        return 'weapon';
      case 'offHand':
        if (k === 'lantern') return 'lantern';
        if (k === 'book') return 'book';
        return 'shield';
      case 'amulet':
        return 'amulet';
      case 'head':
        return 'hat';
      case 'feet':
        return 'boots';
      default:
        return 'clothes';
    }
  }
  return `g:${shape}`;
}

function buildItem(item: ItemDef): THREE.Object3D {
  const sink = new GeometrySink();
  const k = new Kit(sink);
  const c = item.icon.color;
  const acc = item.icon.accent;
  const v = item.visual;
  const kind = kindOf(item);
  const VC = IM.vc;
  const GL = IM.gloss;
  const MT = IM.metal;

  switch (kind) {
    case 'herb': {
      const leaf = c;
      const dark = acc ?? shade(c, 0.7);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.3;
        const tilt = 0.5 + (i % 3) * 0.18;
        const len = 0.1 + (i % 4) * 0.018;
        k.sphere(VC, 0.022, len, 0.008, Math.cos(a) * 0.035, len * 0.85, Math.sin(a) * 0.035, { ry: -a + Math.PI / 2, rz: 0, rx: 0, color: i % 2 ? leaf : dark, w: 6, h: 5 });
        k.at(Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02, -a + Math.PI / 2, 1, 0, -tilt).sphere(VC, 0.02, len, 0.007, 0, len * 0.9, 0, { color: i % 2 ? leaf : dark, w: 6, h: 5 });
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        const x = Math.cos(a) * 0.025;
        const z = Math.sin(a) * 0.025;
        k.rod(VC, x, 0, z, x * 2, 0.24, z * 2, 0.005, { color: dark, seg: 4 });
        for (let j = 0; j < 4; j++) k.sphere(VC, 0.011, 0.012, 0.011, x * 2, 0.19 + j * 0.017, z * 2, { color: '#8a72c8', w: 5, h: 4 });
      }
      break;
    }
    case 'moonwort': {
      const dark = acc ?? '#3a6a4a';
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        k.at(Math.cos(a) * 0.02, 0.005, Math.sin(a) * 0.02, -a + Math.PI / 2, 1, 0, -1.0).sphere(VC, 0.024, 0.075, 0.006, 0, 0.065, 0, { color: i % 2 ? dark : shade(dark, 1.25), w: 6, h: 5 });
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.2 + 0.4;
        const x = Math.cos(a) * 0.035;
        const z = Math.sin(a) * 0.035;
        const h = 0.2 + i * 0.03;
        k.rod(VC, 0, 0, 0, x, h, z, 0.004, { color: '#4a7a5a', seg: 4 });
        // hängende Glockenblüte
        k.cone(IM.moon, 0.022, 0.035, x, h - 0.02, z, { seg: 6 });
        k.sphere(IM.moon, 0.012, 0.012, 0.012, x, h - 0.002, z, { w: 6, h: 4 });
        k.sphere(IM.glow, 0.004, 0.004, 0.004, x, h - 0.04, z, { color: '#d8ecff', w: 4, h: 3 });
      }
      break;
    }
    case 'mushroom': {
      const cap = c;
      const stem = acc ?? '#e8dcc0';
      const shrooms: [number, number, number, number][] = [[0, 0, 1, 0], [0.06, 0.03, 0.7, 0.3], [-0.045, 0.04, 0.55, -0.35]];
      for (const [x, z, s, tilt] of shrooms) {
        const kk = k.at(x, 0, z, 0, s, 0, tilt);
        kk.cylB(VC, 0.028, 0.075, 0, 0, 0, { top: 0.75, color: stem, seg: 8 });
        kk.part(GEO.hemi(10, 4), VC, 0, 0.068, 0, 0.058, 0.04, 0.058, { color: cap });
        kk.cyl(VC, 0.052, 0.006, 0, 0.068, 0, { color: shade(stem, 0.85), seg: 10 });
      }
      break;
    }
    case 'flower': {
      const petal = c;
      const green = acc ?? '#4a7a2a';
      for (let f = 0; f < 2; f++) {
        const x = f ? 0.04 : -0.02;
        const z = f ? 0.02 : -0.01;
        const h = f ? 0.17 : 0.23;
        k.rod(VC, x * 0.3, 0, z * 0.3, x, h, z, 0.005, { color: green, seg: 4 });
        k.at(x * 0.5, h * 0.4, z * 0.5, f * 2, 1, 0, 0.9).sphere(VC, 0.012, 0.035, 0.005, 0, 0.03, 0, { color: green, w: 5, h: 4 });
        const fk = k.at(x, h, z, f, 1, 0.5, 0);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          fk.sphere(VC, 0.022, 0.004, 0.009, Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02, { ry: -a, color: i % 2 ? petal : shade(petal, 1.15), w: 5, h: 3 });
        }
        fk.sphere(VC, 0.013, 0.008, 0.013, 0, 0.003, 0, { color: shade(petal, 0.6), w: 6, h: 4 });
      }
      break;
    }
    case 'bottle': {
      const liquid = c;
      if (item.icon.shape === 'bottle') {
        // schlanke Metflasche
        k.geo(GEO.lathe('bottleTall', lp(0, 0, 0.042, 0, 0.046, 0.02, 0.046, 0.13, 0.03, 0.17, 0.014, 0.19, 0.014, 0.23, 0)), GL, 0, 0, 0, 1, 1, 1, { color: mix(liquid, '#5a3a10', 0.35) });
        k.cylB(VC, 0.016, 0.03, 0, 0.215, 0, { color: '#a07850', seg: 6 });
        k.cyl(VC, 0.047, 0.05, 0, 0.08, 0, { color: '#e8dcb8', seg: 12 });
      } else {
        // bauchige Phiole
        k.geo(GEO.lathe('flask', lp(0, 0, 0.03, 0.002, 0.058, 0.03, 0.064, 0.065, 0.05, 0.1, 0.02, 0.12, 0.016, 0.17, 0.02, 0.175, 0)), GL, 0, 0, 0, 1, 1, 1, { color: liquid });
        k.cylB(VC, 0.019, 0.03, 0, 0.165, 0, { color: '#9a7048', seg: 6 });
        k.cyl(GL, 0.02, 0.012, 0, 0.13, 0, { color: acc ?? '#e8e0d0', seg: 8 });
        k.sphere(IM.glow, 0.012, 0.018, 0.006, -0.035, 0.07, 0.045, { color: mix(liquid, '#ffffff', 0.7), w: 5, h: 4 });
      }
      break;
    }
    case 'pouch': {
      const dark = c === '#2a2a2a' || new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l < 0.2;
      const col = dark ? '#8a6a44' : c;
      k.geo(GEO.lathe('pouch', lp(0, 0, 0.05, 0.004, 0.075, 0.035, 0.07, 0.08, 0.035, 0.11, 0.022, 0.12, 0.04, 0.15, 0.03, 0.16, 0)), VC, 0, 0, 0, 1, 1, 1, { color: col });
      k.part(GEO.torus(0.3, 5, 10), VC, 0, 0.115, 0, 0.025, 0.025, 0.025, { rx: Math.PI / 2, color: '#5a3a22' });
      if (dark) for (let i = 0; i < 4; i++) k.geo(rockGeo(40 + i, 0, 0.3), VC, Math.cos(i * 1.7) * 0.02, 0.15, Math.sin(i * 1.7) * 0.02, 0.016, 0.014, 0.016, { color: '#1e1e1e' });
      break;
    }
    case 'book': {
      const cover = v?.color ?? c;
      const gold = v?.color2 ?? acc ?? '#c8a040';
      k.boxB(VC, 0.2, 0.05, 0.27, 0, 0, 0, { color: cover });
      k.boxB(VC, 0.185, 0.038, 0.255, 0.012, 0.006, 0, { color: '#efe4c8' });
      k.boxB(MT, 0.03, 0.054, 0.03, 0.085, -0.002, 0.12, { color: gold });
      k.boxB(MT, 0.03, 0.054, 0.03, 0.085, -0.002, -0.12, { color: gold });
      k.boxB(VC, 0.012, 0.054, 0.275, -0.1, -0.002, 0, { color: shade(cover, 0.75) });
      k.boxB(MT, 0.06, 0.052, 0.06, 0.02, -0.001, 0, { color: gold });
      break;
    }
    case 'letter': {
      k.boxB(VC, 0.2, 0.006, 0.13, 0, 0, 0, { color: c });
      k.boxB(VC, 0.2, 0.004, 0.065, 0, 0.006, -0.03, { color: shade(c, 0.93), rx: 0.08 });
      k.cylB(GL, 0.018, 0.008, 0.0, 0.009, 0.0, { color: acc ?? '#a01a1a', seg: 10 });
      break;
    }
    case 'scroll': {
      k.cyl(VC, 0.028, 0.22, 0, 0.028, 0, { rz: Math.PI / 2, color: c, seg: 10 });
      k.cyl(VC, 0.03, 0.02, 0, 0.028, 0, { rz: Math.PI / 2, color: acc ?? '#5a2a1a', seg: 10 });
      k.boxB(VC, 0.16, 0.004, 0.08, 0, 0, 0.06, { color: shade(c, 0.95) });
      break;
    }
    case 'ingot': {
      k.part(GEO.cyl(4, 0.72), MT, 0, 0.025, 0, 0.11, 0.05, 0.06, { ry: Math.PI / 4, color: c });
      k.part(GEO.cyl(4, 0.72), MT, 0.02, 0.075, 0.01, 0.11, 0.05, 0.06, { ry: Math.PI / 4 + 0.3, color: shade(c, 1.08) });
      break;
    }
    case 'fitting': {
      k.part(GEO.torus(0.12, 4, 20), MT, 0, 0.022, 0, 0.13, 0.13, 0.22, { rx: Math.PI / 2, color: c });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        k.cylB(MT, 0.012, 0.035, Math.cos(a) * 0.13, 0.005, Math.sin(a) * 0.13, { color: shade(c, 0.7), seg: 6 });
      }
      break;
    }
    case 'weapon':
      buildWeapon(k, v?.kind ?? item.icon.shape, v?.color ?? c, v?.color2 ?? acc ?? '#6a4a2a', v?.color3 ?? '#b08a3a');
      break;
    case 'shield': {
      const col = v?.color ?? c;
      const c2 = v?.color2 ?? '#d8c8a0';
      const rim = v?.color3 ?? '#9aa0a8';
      if (v?.kind === 'shield_heater') {
        const s = new THREE.Shape();
        s.moveTo(-0.22, 0.2);
        s.lineTo(0.22, 0.2);
        s.lineTo(0.22, 0.02);
        s.quadraticCurveTo(0.2, -0.22, 0, -0.32);
        s.quadraticCurveTo(-0.2, -0.22, -0.22, 0.02);
        s.closePath();
        const g = GEO.custom('heater', () => new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 }));
        k.geo(g, VC, 0, 0.012, 0, 1, 1, 1, { rx: -Math.PI / 2, color: col });
        k.boxB(VC, 0.05, 0.012, 0.42, 0, 0.052, -0.03, { color: c2 });
        k.boxB(VC, 0.36, 0.012, 0.05, 0, 0.052, -0.08, { color: c2 });
      } else {
        k.cylB(VC, 0.3, 0.03, 0, 0.01, 0, { color: col, seg: 20 });
        k.part(GEO.torus(0.08, 4, 24), MT, 0, 0.03, 0, 0.3, 0.3, 0.3, { rx: Math.PI / 2, color: rim });
        k.part(GEO.hemi(10, 4), MT, 0, 0.04, 0, 0.07, 0.05, 0.07, { color: rim });
        for (let i = 0; i < 4; i++) k.boxB(VC, 0.025, 0.004, 0.2, Math.cos(i * 1.57) * 0.16, 0.04, Math.sin(i * 1.57) * 0.16, { ry: i * 1.57, color: c2 });
      }
      break;
    }
    case 'lantern': {
      const brass = v?.color ?? '#b08a3a';
      k.cylB(MT, 0.07, 0.03, 0, 0, 0, { color: brass, seg: 6 });
      k.cylB(IM.lantern, 0.055, 0.14, 0, 0.03, 0, { seg: 6 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.boxB(MT, 0.008, 0.14, 0.008, Math.cos(a) * 0.058, 0.03, Math.sin(a) * 0.058, { color: brass });
      }
      k.cylB(MT, 0.075, 0.05, 0, 0.17, 0, { color: brass, top: 0.3, seg: 6 });
      k.part(GEO.torus(0.12, 4, 12), MT, 0, 0.25, 0, 0.035, 0.035, 0.035, { color: brass });
      break;
    }
    case 'amulet': {
      const metal = item.id === 'amulet_star' ? '#c8ccd4' : v?.color ?? c;
      const gem = v?.color ?? c;
      const chain = v?.color2 ?? acc ?? '#c8a040';
      const isStar = item.id.startsWith('amulet_star');
      k.part(GEO.torus(0.04, 4, 24), MT, 0, 0.006, 0.06, 0.09, 0.11, 0.09, { rx: Math.PI / 2, color: isStar ? '#c8ccd4' : chain });
      if (isStar) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = i % 2 ? 0.035 : 0.06;
          k.boxB(MT, 0.016, 0.01, r, Math.cos(a) * r * 0.5, 0.0, -0.05 + Math.sin(a) * r * 0.5, { ry: -a + Math.PI / 2, color: chain });
        }
        k.sphere(IM.star, 0.026, 0.02, 0.026, 0, 0.016, -0.05, { w: 8, h: 6 });
      } else if (item.id.includes('bone')) {
        k.geo(GEO.lathe('fang', lp(0, 0, 0.014, 0.01, 0.012, 0.05, 0.002, 0.08, 0, 0.082)), VC, 0, 0.012, -0.03, 1, 1, 1, { rx: Math.PI / 2, color: metal });
      } else {
        // Eichenblatt
        for (let i = 0; i < 3; i++) k.sphere(MT, 0.02, 0.006, 0.026, (i - 1) * 0.016, 0.006, -0.05 - Math.abs(i - 1) * -0.006, { color: metal, w: 6, h: 3 });
        k.sphere(VC, 0.008, 0.008, 0.008, 0, 0.012, -0.05, { color: chain === metal ? gem : chain });
      }
      break;
    }
    case 'coin': {
      const col = c;
      const coins: [number, number, number, number, number][] = [
        [0, 0, 0, 0, 0], [0.004, 0.006, 0.003, 0.1, 0], [-0.002, 0.012, -0.002, 0.05, 0], [0.04, 0, 0.02, 0, 0.0], [-0.035, 0.0, 0.03, 0, 0.0], [0.03, 0.012, -0.03, 0, 0.35], [-0.03, 0.003, -0.025, 0, 0.1],
      ];
      for (const [x, y, z, , tilt] of coins) k.cylB(MT, 0.022, 0.0055, x, y, z, { color: shade(col, 0.9 + ((x * 100) % 3) * 0.05), seg: 14, rx: tilt });
      break;
    }
    case 'crate': {
      k.boxB(VC, 0.3, 0.26, 0.3, 0, 0, 0, { color: '#a07850' });
      for (const s of [-1, 1]) {
        k.boxB(VC, 0.31, 0.04, 0.04, 0, 0.0, s * 0.135, { color: '#7a5434' });
        k.boxB(VC, 0.31, 0.04, 0.04, 0, 0.22, s * 0.135, { color: '#7a5434' });
        k.boxB(VC, 0.04, 0.26, 0.31, s * 0.135, 0, 0, { color: '#7a5434' });
      }
      break;
    }
    case 'barrel': {
      k.geo(GEO.lathe('keg', lp(0, 0, 0.12, 0, 0.145, 0.15, 0.12, 0.3, 0, 0.3), 14), VC, 0, 0, 0, 1, 1, 1, { color: c });
      for (const y of [0.04, 0.26]) k.cyl(MT, 0.127, 0.022, 0, y, 0, { color: acc ?? '#5a5a5a', seg: 14, open: true });
      k.cyl(MT, 0.148, 0.025, 0, 0.15, 0, { color: acc ?? '#5a5a5a', seg: 14, open: true });
      k.cylB(VC, 0.02, 0.03, 0, 0.14, 0.14, { rx: Math.PI / 2, color: '#6a4a2a', seg: 6 });
      break;
    }
    case 'pearl': {
      k.part(GEO.hemi(10, 4), VC, 0, 0.0, 0, 0.07, 0.025, 0.05, { rx: Math.PI, color: '#2a2a3a', ry: 0.2 });
      k.part(GEO.hemi(10, 4), GL, 0, 0.002, 0, 0.065, 0.004, 0.046, { color: '#d8d0e0' });
      k.at(0, 0.0, -0.045, 0.2, 1, -1.1).part(GEO.hemi(10, 4), VC, 0, 0, 0.045, 0.07, 0.022, 0.05, { color: '#3a3a4a' });
      k.sphere(GL, 0.022, 0.022, 0.022, 0, 0.022, 0.005, { color: c, w: 12, h: 9 });
      break;
    }
    case 'gem': {
      k.geo(rockGeo(77, 0, 0.18), GL, 0, 0.035, 0, 0.045, 0.035, 0.035, { color: c });
      k.geo(rockGeo(78, 0, 0.2), GL, 0.05, 0.015, 0.02, 0.018, 0.015, 0.018, { color: shade(c, 0.85) });
      k.sphere(IM.glow, 0.006, 0.006, 0.006, -0.01, 0.06, 0.012, { color: '#fff0c0', w: 4, h: 3 });
      break;
    }
    case 'clothes': {
      const a = v?.color ?? c;
      const b = v?.color2 ?? shade(a, 0.8);
      const belt = v?.color3 ?? '#5a3a22';
      k.boxB(VC, 0.34, 0.05, 0.26, 0, 0, 0, { color: b });
      k.boxB(VC, 0.3, 0.05, 0.24, 0.01, 0.045, 0.005, { color: a, ry: 0.06 });
      k.sphere(VC, 0.15, 0.02, 0.12, 0.01, 0.095, 0.0, { color: a });
      k.boxB(VC, 0.04, 0.012, 0.25, 0.08, 0.1, 0.0, { color: belt });
      k.boxB(MT, 0.03, 0.016, 0.03, 0.08, 0.1, 0.09, { color: '#c8a040' });
      break;
    }
    case 'hat': {
      const a = v?.color ?? c;
      const b = v?.color2 ?? shade(a, 0.8);
      switch (v?.kind) {
        case 'helm':
          k.part(GEO.hemi(12, 5), MT, 0, 0.0, 0, 0.12, 0.14, 0.13, { color: a });
          k.cylB(MT, 0.124, 0.025, 0, 0, 0, { color: b, seg: 12 });
          k.boxB(MT, 0.025, 0.09, 0.012, 0, -0.04, 0.13, { color: b, rx: -0.1 });
          break;
        case 'hat_feather':
          k.cylB(VC, 0.2, 0.012, 0, 0, 0, { color: a, seg: 16 });
          k.cylB(VC, 0.1, 0.1, 0, 0.01, 0, { color: a, top: 0.85, seg: 12 });
          k.cylB(VC, 0.102, 0.02, 0, 0.015, 0, { color: b, seg: 12 });
          k.at(0.06, 0.06, -0.06, 0.6, 1, 0, -0.9).sphere(VC, 0.02, 0.12, 0.006, 0, 0.1, 0, { color: v?.color3 ?? '#8a6a3a' });
          break;
        case 'circlet':
          k.part(GEO.torus(0.06, 4, 20), MT, 0, 0.006, 0, 0.1, 0.1, 0.1, { rx: Math.PI / 2, color: a });
          k.sphere(GL, 0.012, 0.012, 0.012, 0, 0.01, 0.1, { color: b });
          break;
        case 'hood':
          k.geo(GEO.lathe('hood', lp(0, 0, 0.16, 0, 0.15, 0.06, 0.1, 0.13, 0.03, 0.17, 0, 0.17)), VC, 0, 0, 0, 1, 1, 1, { color: a });
          k.part(GEO.torus(0.2, 4, 14), VC, 0, 0.01, 0, 0.16, 0.16, 0.12, { rx: Math.PI / 2, color: b });
          break;
        default:
          k.part(GEO.hemi(12, 5), VC, 0, 0, 0, 0.11, 0.09, 0.11, { color: a });
          k.part(GEO.torus(0.18, 4, 14), VC, 0, 0.01, 0, 0.11, 0.11, 0.11, { rx: Math.PI / 2, color: b });
      }
      break;
    }
    case 'boots': {
      const a = v?.color ?? c;
      const b = v?.color2 ?? shade(a, 0.7);
      for (const s of [-1, 1]) {
        const bk = k.at(s * 0.065, 0, 0, s * 0.12);
        bk.boxB(VC, 0.08, 0.06, 0.22, 0, 0, 0.03, { color: a });
        bk.boxB(VC, 0.084, 0.012, 0.23, 0, 0, 0.03, { color: b });
        bk.cylB(VC, 0.045, 0.16, 0, 0.04, -0.04, { color: a, seg: 8, top: 1.1 });
        bk.cylB(VC, 0.05, 0.025, 0, 0.18, -0.04, { color: b, seg: 8 });
      }
      break;
    }
    default:
      buildGeneric(k, item.icon.shape, c, acc);
  }

  const g = sink.build();
  const root = new THREE.Group();
  root.add(g);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return root;
}

function buildWeapon(k: Kit, kind: string, col: string, c2: string, c3: string): void {
  const VC = IM.vc;
  const MT = IM.metal;
  // liegt flach entlang X, Klinge nach +X
  const blade = (len: number, w: number) => {
    k.boxB(MT, len, 0.012, w, len / 2 + 0.02, 0.016, 0, { color: col });
    k.part(GEO.cyl(4, 0), MT, len + 0.02 + w * 0.6, 0.022, 0, w * 0.7, w * 1.2, 0.006, { rz: -Math.PI / 2, ry: 0, color: col, rx: Math.PI / 2 });
    k.boxB(MT, len * 0.85, 0.014, w * 0.18, len * 0.45, 0.016, 0, { color: shade(col, 0.85) });
  };
  switch (kind) {
    case 'sword':
    case 'longsword':
    case 'dagger': {
      const len = kind === 'longsword' ? 0.82 : kind === 'dagger' ? 0.22 : 0.58;
      const w = kind === 'dagger' ? 0.032 : 0.048;
      blade(len, w);
      k.boxB(MT, 0.03, 0.036, kind === 'dagger' ? 0.1 : 0.18, 0.005, 0.004, 0, { color: c3 });
      const grip = kind === 'longsword' ? 0.2 : 0.11;
      k.cyl(VC, 0.016, grip, -grip / 2 - 0.01, 0.02, 0, { rz: Math.PI / 2, color: c2, seg: 6 });
      k.sphere(MT, 0.024, 0.024, 0.024, -grip - 0.025, 0.022, 0, { color: c3, w: 8, h: 6 });
      break;
    }
    case 'axe': {
      k.cyl(VC, 0.016, 0.5, 0.0, 0.017, 0, { rz: Math.PI / 2, color: c2, seg: 6 });
      k.boxB(MT, 0.06, 0.03, 0.06, 0.22, 0.002, 0, { color: col });
      k.part(GEO.cyl(3, 1), MT, 0.22, 0.017, 0.09, 0.07, 0.03, 0.07, { rx: Math.PI / 2, ry: 0, color: col });
      break;
    }
    case 'hammer': {
      k.cyl(VC, 0.017, 0.36, 0.0, 0.017, 0, { rz: Math.PI / 2, color: c2, seg: 6 });
      k.boxB(MT, 0.08, 0.075, 0.16, 0.17, 0.0, 0, { color: col });
      break;
    }
    case 'staff': {
      k.cyl(VC, 0.022, 1.3, 0, 0.024, 0, { rz: Math.PI / 2, color: col, seg: 7, top: 0.8 });
      k.sphere(VC, 0.04, 0.035, 0.035, 0.66, 0.03, 0, { color: c2 });
      break;
    }
    case 'sickle': {
      k.cyl(VC, 0.018, 0.16, -0.08, 0.018, 0, { rz: Math.PI / 2, color: c2, seg: 6 });
      k.part(GEO.torus(0.07, 4, 16, Math.PI * 1.1), MT, 0.1, 0.008, -0.08, 0.12, 0.12, 0.12, { rx: Math.PI / 2, color: col });
      break;
    }
    case 'hoe': {
      k.cyl(VC, 0.018, 1.1, 0, 0.018, 0, { rz: Math.PI / 2, color: c2, seg: 6 });
      k.boxB(MT, 0.03, 0.02, 0.16, 0.56, 0.004, 0.06, { color: col });
      break;
    }
    case 'fishing_rod': {
      k.cyl(VC, 0.012, 1.4, 0, 0.012, 0, { rz: Math.PI / 2, color: col, seg: 6, top: 0.4 });
      k.part(GEO.torus(0.15, 4, 12), VC, -0.45, 0.02, 0.06, 0.05, 0.05, 0.05, { rx: Math.PI / 2, color: c2 });
      break;
    }
    case 'ladle': {
      k.cyl(VC, 0.012, 0.4, 0, 0.014, 0, { rz: Math.PI / 2, color: col, seg: 6 });
      k.part(GEO.hemi(10, 4), VC, 0.24, 0.05, 0, 0.06, 0.05, 0.06, { rx: Math.PI, color: c2 });
      break;
    }
    default:
      blade(0.5, 0.045);
  }
}

function buildGeneric(k: Kit, shape: string, c: string, acc?: string): void {
  const VC = IM.vc;
  const GL = IM.gloss;
  const MT = IM.metal;
  switch (shape) {
    case 'bread':
      k.sphere(VC, 0.12, 0.065, 0.075, 0, 0.045, 0, { color: c });
      for (let i = -1; i <= 1; i++) k.box(VC, 0.012, 0.012, 0.06, i * 0.05, 0.106, 0, { ry: 0.5, color: shade(c, 1.3) });
      break;
    case 'cheese':
      k.cylB(VC, 0.1, 0.07, 0, 0, 0, { color: c, seg: 16 });
      k.cylB(VC, 0.1, 0.012, 0, 0.065, 0, { color: shade(c, 1.08), seg: 16 });
      k.part(GEO.cyl(3, 1), VC, 0.13, 0.025, 0.06, 0.05, 0.05, 0.05, { color: shade(c, 1.1) });
      break;
    case 'apple':
      k.sphere(GL, 0.042, 0.04, 0.042, 0, 0.04, 0, { color: c, w: 12, h: 8 });
      k.rod(VC, 0, 0.075, 0, 0.006, 0.095, 0.003, 0.004, { color: '#4a3020', seg: 4 });
      k.sphere(VC, 0.012, 0.003, 0.022, 0.01, 0.086, 0.012, { color: '#4a8a2a', ry: 0.6 });
      break;
    case 'stew':
      k.geo(GEO.lathe('bowl', lp(0, 0, 0.05, 0, 0.09, 0.03, 0.1, 0.07, 0.092, 0.07, 0.083, 0.035, 0, 0.03)), VC, 0, 0, 0, 1, 1, 1, { color: '#8a6040' });
      k.cyl(VC, 0.088, 0.008, 0, 0.058, 0, { color: c, seg: 14 });
      for (let i = 0; i < 4; i++) k.sphere(VC, 0.012, 0.01, 0.012, Math.cos(i * 1.9) * 0.04, 0.064, Math.sin(i * 1.9) * 0.04, { color: i % 2 ? '#c8783a' : '#e8c060', w: 5, h: 4 });
      k.rod(VC, 0.02, 0.06, 0.02, 0.12, 0.12, 0.08, 0.008, { color: '#b08a5a', seg: 4 });
      break;
    case 'mug':
      k.cylB(VC, 0.055, 0.13, 0, 0, 0, { color: '#8a6440', seg: 10, top: 0.92 });
      k.cyl(MT, 0.058, 0.014, 0, 0.025, 0, { color: '#6a6a6a', seg: 10 });
      k.cyl(MT, 0.054, 0.014, 0, 0.105, 0, { color: '#6a6a6a', seg: 10 });
      k.part(GEO.torus(0.22, 4, 10, Math.PI), VC, 0.06, 0.065, 0, 0.035, 0.04, 0.035, { rz: -Math.PI / 2, color: '#6a4a30' });
      k.cyl(VC, 0.05, 0.015, 0, 0.13, 0, { color: acc ?? '#f0e8d8', seg: 10 });
      break;
    case 'fish':
      k.sphere(VC, 0.13, 0.03, 0.045, 0, 0.03, 0, { color: c });
      k.part(GEO.cyl(3, 0), VC, -0.15, 0.03, 0, 0.05, 0.06, 0.012, { rz: Math.PI / 2, color: shade(c, 0.85) });
      k.sphere(VC, 0.008, 0.008, 0.004, 0.1, 0.04, 0.04, { color: '#202020' });
      break;
    case 'cake':
      k.cylB(VC, 0.09, 0.06, 0, 0, 0, { color: c, seg: 16 });
      k.cylB(VC, 0.092, 0.015, 0, 0.055, 0, { color: shade(c, 1.25), seg: 16 });
      for (let i = 0; i < 5; i++) k.sphere(GL, 0.012, 0.008, 0.012, Math.cos(i * 1.25) * 0.05, 0.072, Math.sin(i * 1.25) * 0.05, { color: '#e8a830', w: 5, h: 4 });
      break;
    case 'leather':
      k.geo(rockGeo(55, 1, 0.12), VC, 0, 0.025, 0, 0.16, 0.025, 0.12, { color: c });
      k.cyl(VC, 0.035, 0.24, 0, 0.06, -0.06, { rz: Math.PI / 2, color: shade(c, 0.9), seg: 8 });
      break;
    case 'wool':
      k.sphere(VC, 0.065, 0.06, 0.065, 0, 0.06, 0, { color: c, w: 10, h: 8 });
      for (let i = 0; i < 4; i++) k.part(GEO.torus(0.06, 3, 16), VC, 0, 0.06, 0, 0.066, 0.066, 0.066, { rx: i * 0.8, ry: i * 1.1, color: shade(c, 0.92) });
      k.rod(VC, 0.05, 0.03, 0.03, 0.14, 0.004, 0.08, 0.006, { color: c, seg: 4 });
      break;
    case 'bell':
      // Viehglocke: liegt gekippt im Gras, Lederband daneben
      k.geo(GEO.lathe('cowbell', lp(0.058, 0, 0.062, 0.006, 0.055, 0.016, 0.046, 0.05, 0.036, 0.082, 0.02, 0.098, 0, 0.1), 12), MT, 0, 0.05, 0, 1, 1, 1, { rz: 1.25, color: c });
      k.sphere(MT, 0.014, 0.014, 0.014, 0.012, 0.03, 0, { color: shade(c, 0.6), w: 6, h: 5 });
      k.part(GEO.torus(0.2, 4, 12), VC, -0.115, 0.012, 0.02, 0.05, 0.05, 0.05, { rx: Math.PI / 2, color: acc ?? '#8a3a22' });
      break;
    case 'feather':
      for (let f = 0; f < 2; f++) {
        const kk = k.at(f * 0.03, 0.006 + f * 0.006, f * 0.04, f * 0.5);
        kk.rod(VC, -0.12, 0, 0, 0.12, 0, 0, 0.003, { color: '#d8d0c0', seg: 4 });
        kk.sphere(VC, 0.1, 0.004, 0.022, 0.03, 0.002, 0.0, { color: c });
      }
      break;
    case 'candle':
      for (let i = 0; i < 2; i++) {
        k.cyl(VC, 0.016, 0.16, 0, 0.016, i * 0.04 - 0.02, { rz: Math.PI / 2, ry: i * 0.2, color: c, seg: 8 });
        k.box(VC, 0.012, 0.004, 0.004, 0.085, 0.016, i * 0.04 - 0.02, { color: '#2a2a2a' });
      }
      break;
    case 'rope':
      for (let i = 0; i < 3; i++) k.part(GEO.torus(0.2, 5, 16), VC, 0, 0.02 + i * 0.03, 0, 0.09 - i * 0.008, 0.09 - i * 0.008, 0.09 - i * 0.008, { rx: Math.PI / 2, color: shade(c, 1 - i * 0.06) });
      break;
    case 'key':
      k.part(GEO.torus(0.25, 4, 10), MT, -0.05, 0.01, 0, 0.03, 0.03, 0.03, { rx: Math.PI / 2, color: c });
      k.boxB(MT, 0.1, 0.012, 0.012, 0.02, 0.004, 0, { color: c });
      k.boxB(MT, 0.02, 0.012, 0.03, 0.06, 0.004, 0.012, { color: c });
      break;
    default:
      // Stoffbündel
      k.sphere(VC, 0.1, 0.07, 0.085, 0, 0.065, 0, { color: c });
      k.sphere(VC, 0.03, 0.035, 0.03, 0, 0.14, 0, { color: shade(c, 0.85) });
      k.part(GEO.torus(0.25, 4, 10), VC, 0, 0.12, 0, 0.035, 0.035, 0.035, { rx: Math.PI / 2, color: acc ?? '#6a4a2a' });
  }
  void MT;
}
