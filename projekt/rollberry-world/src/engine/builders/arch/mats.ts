import * as THREE from 'three';
import { mulberry32 } from '../../../core/math';
import type { MaterialLibrary } from '../materials';
import { aliasMaterial } from './mesh';

/**
 * Teil B1 – lokale, gecachte Zusatzmaterialien.
 * Vertex-Farb-Varianten der gemeinsamen Texturmaterialien erlauben viele unterschiedlich
 * getönte Bauteile (Putzfarben, Steintöne, Ladenfarben) in EINEM Drawcall pro Material.
 */
export interface LocalMats {
  /** Kalkputz, Tönung per Vertex-Farbe */
  plaster: THREE.MeshStandardMaterial;
  /** Bruchstein, Tönung per Vertex-Farbe (Standard '#d8d2c8') */
  stone: THREE.MeshStandardMaterial;
  /** Quader, Tönung per Vertex-Farbe (Standard '#e0dad0') */
  ashlar: THREE.MeshStandardMaterial;
  /** Bretter, Tönung per Vertex-Farbe */
  planks: THREE.MeshStandardMaterial;
  /** Holzmaserung + Vertex-Farbe (gemeinsam: mats.vertexColorWood) */
  wood: THREE.MeshStandardMaterial;
  /** einfarbig per Vertex-Farbe (gemeinsam: mats.vertexColor) */
  plain: THREE.MeshStandardMaterial;
  /** Metall per Vertex-Farbe (Eisen, Messing) */
  metal: THREE.MeshStandardMaterial;
  /** Aushängeschilder: Atlas mit gemalten Symbolen */
  sign: THREE.MeshStandardMaterial;
  /** Laub (Efeu, Blumen, Ranken): Alpha-Test, doppelseitig, Vertex-Farbe */
  leaf: THREE.MeshStandardMaterial;
  /** dunkle Öffnungen (Türnische, Schallöffnungen) – nicht schattenwerfend nötig */
  dark: THREE.MeshStandardMaterial;
  /** Stroh (natürlicher, weniger gesättigt als das gemeinsame Strohdach) */
  thatch: THREE.MeshStandardMaterial;
  /** Dachdeckung der Nahfassung, Tönung per Vertex-Farbe */
  tiles: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  straw: THREE.MeshStandardMaterial;
  /** Irrlicht-Halo (Sprite-Textur) */
  wispTex: THREE.CanvasTexture;
  /** UV-Rechteck [u0,v0,u1,v1] eines Schildsymbols im Atlas */
  signCell(icon: string): [number, number, number, number];
}

const cache = new WeakMap<MaterialLibrary, LocalMats>();

function vc(base: THREE.MeshStandardMaterial, name: string): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.vertexColors = true;
  m.color.set('#ffffff');
  m.name = name;
  return m;
}

export const SIGN_ICONS = ['mug', 'anvil', 'mortar', 'sack', 'cross', 'horseshoe', 'scroll', 'fish', 'wheat', 'wood', 'sun', 'heart', 'star', 'key', 'wheel', 'tree'] as const;
/** LOOK: Hauszeichen (Wappenschilde über Haustüren ohne Ladenschild) */
export const HOUSE_EMBLEMS = ['sun', 'heart', 'star', 'key', 'wheel', 'tree'] as const;

export function localMats(mats: MaterialLibrary): LocalMats {
  let lm = cache.get(mats);
  if (lm) return lm;
  const atlas = signAtlas();
  const leafTex = leafTexture();
  const lmNew: LocalMats = {
    plaster: vc(mats.plaster('#ffffff'), 'b1.plasterVC'),
    stone: vc(mats.stoneWall, 'b1.stoneVC'),
    ashlar: vc(mats.ashlar, 'b1.ashlarVC'),
    planks: vc(mats.planks('#ffffff'), 'b1.planksVC'),
    wood: mats.vertexColorWood,
    plain: mats.vertexColor,
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.75, name: 'b1.metalVC' }),
    sign: new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.75, name: 'b1.signs' }),
    leaf: new THREE.MeshStandardMaterial({
      map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8, name: 'b1.leaf',
    }),
    dark: new THREE.MeshStandardMaterial({ color: '#16110c', roughness: 1, name: 'b1.dark' }),
    thatch: (() => {
      const m = mats.roof('thatch').clone();
      m.color.set('#ad9f86');
      m.name = 'b1.thatch';
      return m;
    })(),
    tiles: vc(mats.roof('red'), 'b1.tilesVC'),
    slate: vc(mats.roof('slate'), 'b1.slateVC'),
    straw: vc(mats.roof('thatch'), 'b1.strawVC'),
    wispTex: wispTexture(),
    signCell(icon) {
      let i = SIGN_ICONS.indexOf(icon as (typeof SIGN_ICONS)[number]);
      if (i < 0) i = SIGN_ICONS.length - 1;
      const cx = i % 4, cy = Math.floor(i / 4);
      const pad = 2 / 512;
      // CanvasTexture: flipY → Canvas oben = v 1
      return [cx / 4 + pad, 1 - (cy + 1) / 4 + pad, (cx + 1) / 4 - pad, 1 - cy / 4 - pad];
    },
  };
  // weniger Materialien → weniger Drawcalls: Eisen & dunkle Öffnungen als Vertex-Farben des Grundmaterials
  aliasMaterial(lmNew.metal, lmNew.plain);
  aliasMaterial(lmNew.dark, lmNew.plain, '#17120d');
  lm = lmNew;
  cache.set(mats, lm);
  return lm;
}

// ───────────────────────── Schilder-Atlas ─────────────────────────

function signAtlas(): THREE.CanvasTexture {
  const S = 512, C = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rnd = mulberry32(777);
  const boards: Record<string, string> = {
    mug: '#2f4a2c', anvil: '#5a2420', mortar: '#2c4a3a', sack: '#5a4224', cross: '#283c5a', horseshoe: '#4a3020',
    scroll: '#2a3450', fish: '#24484e', wheat: '#5a2e1e', wood: '#6a4a2c',
    sun: '#2c3e6a', heart: '#e8dcc0', star: '#1e2e4e', key: '#5a2a24', wheel: '#3a5a34', tree: '#d8c8a0',
  };
  SIGN_ICONS.forEach((icon, i) => {
    const x0 = (i % 4) * C, y0 = Math.floor(i / 4) * C;
    // Holzgrund
    g.fillStyle = '#6a4a2c';
    g.fillRect(x0, y0, C, C);
    for (let k = 0; k < 50; k++) {
      g.strokeStyle = `rgba(40,25,12,${0.15 + rnd() * 0.25})`;
      g.lineWidth = 1;
      const yy = y0 + rnd() * C;
      g.beginPath();
      g.moveTo(x0, yy);
      g.bezierCurveTo(x0 + C * 0.3, yy + (rnd() - 0.5) * 6, x0 + C * 0.7, yy + (rnd() - 0.5) * 6, x0 + C, yy);
      g.stroke();
    }
    if (icon === 'wood') return;
    // bemalte Fläche mit Rand
    g.fillStyle = boards[icon];
    roundRect(g, x0 + 7, y0 + 7, C - 14, C - 14, 10);
    g.fill();
    g.strokeStyle = '#d8b25a';
    g.lineWidth = 4;
    roundRect(g, x0 + 12, y0 + 12, C - 24, C - 24, 8);
    g.stroke();
    g.save();
    g.translate(x0 + C / 2, y0 + C / 2);
    drawIcon(g, icon);
    g.restore();
    // Verwitterung
    for (let k = 0; k < 120; k++) {
      g.fillStyle = `rgba(30,20,10,${rnd() * 0.18})`;
      g.fillRect(x0 + rnd() * C, y0 + rnd() * C, 1 + rnd() * 3, 1 + rnd() * 2);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function drawIcon(g: CanvasRenderingContext2D, icon: string) {
  const gold = '#e6bd5c', cream = '#f2e6c8', dark = '#2a1c10', silver = '#c8ccd0';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  switch (icon) {
    case 'mug': {
      // Humpen mit Schaum
      g.fillStyle = gold;
      g.fillRect(-22, -14, 34, 44);
      g.strokeStyle = gold;
      g.lineWidth = 7;
      g.beginPath();
      g.arc(14, 8, 12, -Math.PI / 2, Math.PI / 2);
      g.stroke();
      g.fillStyle = dark;
      g.fillRect(-14, -6, 4, 30);
      g.fillRect(-2, -6, 4, 30);
      g.fillStyle = cream;
      g.beginPath();
      for (const [cx, r] of [[-18, 9], [-6, 11], [7, 10], [14, 7]] as [number, number][]) g.arc(cx, -16, r, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(-12, -26, 6, 0, Math.PI * 2);
      g.arc(2, -27, 7, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'anvil': {
      g.fillStyle = silver;
      g.beginPath();
      g.moveTo(-40, -14);
      g.quadraticCurveTo(-24, -2, -14, -4);
      g.lineTo(-12, 4);
      g.lineTo(-4, 8);
      g.lineTo(-10, 22);
      g.lineTo(-22, 26);
      g.lineTo(26, 26);
      g.lineTo(14, 22);
      g.lineTo(8, 8);
      g.lineTo(26, 4);
      g.lineTo(32, -14);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(-14, -14, 44, 4);
      // Hammer
      g.save();
      g.rotate(-0.6);
      g.fillStyle = gold;
      g.fillRect(-4, -48, 6, 28);
      g.fillStyle = silver;
      g.fillRect(-12, -54, 22, 10);
      g.restore();
      break;
    }
    case 'mortar': {
      g.save();
      g.rotate(0.5);
      g.fillStyle = '#b89060';
      g.fillRect(-4, -46, 9, 44);
      g.beginPath();
      g.arc(0, -46, 7, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = cream;
      g.beginPath();
      g.moveTo(-30, -6);
      g.lineTo(30, -6);
      g.quadraticCurveTo(28, 24, 0, 26);
      g.quadraticCurveTo(-28, 24, -30, -6);
      g.fill();
      g.fillRect(-14, 24, 28, 8);
      g.fillStyle = '#7ab060';
      for (const [x, y, r] of [[-30, -16, 0.6], [-22, -24, -0.2], [26, -18, -0.5]] as [number, number, number][]) {
        g.save();
        g.translate(x, y);
        g.rotate(r);
        g.beginPath();
        g.ellipse(0, 0, 5, 11, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      break;
    }
    case 'sack': {
      g.fillStyle = '#d8c090';
      g.beginPath();
      g.moveTo(-10, -26);
      g.quadraticCurveTo(-36, 0, -30, 26);
      g.quadraticCurveTo(0, 36, 30, 26);
      g.quadraticCurveTo(36, 0, 10, -26);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(-10, -26);
      g.lineTo(-18, -40);
      g.lineTo(0, -34);
      g.lineTo(18, -40);
      g.lineTo(10, -26);
      g.fill();
      g.strokeStyle = '#8a5a30';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(-12, -26);
      g.lineTo(12, -26);
      g.stroke();
      g.fillStyle = gold;
      g.beginPath();
      g.arc(24, 28, 9, 0, Math.PI * 2);
      g.arc(10, 32, 8, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'cross': {
      g.fillStyle = gold;
      g.fillRect(-7, -38, 14, 76);
      g.fillRect(-30, -14, 60, 14);
      break;
    }
    case 'horseshoe': {
      g.strokeStyle = silver;
      g.lineWidth = 15;
      g.lineCap = 'butt';
      g.beginPath();
      g.arc(0, 4, 26, Math.PI * 0.85, Math.PI * 2.15, false);
      g.stroke();
      g.fillStyle = dark;
      for (let k = 0; k < 6; k++) {
        const a = Math.PI * (0.95 + (k / 5) * 1.1);
        g.beginPath();
        g.arc(Math.cos(a) * 26, 4 + Math.sin(a) * 26, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'scroll': {
      g.fillStyle = cream;
      g.fillRect(-26, -30, 52, 58);
      g.fillStyle = '#d8c8a0';
      g.beginPath();
      g.ellipse(0, -30, 32, 7, 0, 0, Math.PI * 2);
      g.ellipse(0, 28, 32, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#6a5a40';
      g.lineWidth = 2.5;
      for (let y = -16; y <= 14; y += 8) {
        g.beginPath();
        g.moveTo(-18, y);
        g.lineTo(18 - (y === 14 ? 14 : 0), y);
        g.stroke();
      }
      g.fillStyle = '#a02a22';
      g.beginPath();
      g.arc(14, 18, 7, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'fish': {
      g.fillStyle = silver;
      g.beginPath();
      g.ellipse(-4, 0, 30, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(22, 0);
      g.lineTo(42, -16);
      g.lineTo(38, 0);
      g.lineTo(42, 16);
      g.closePath();
      g.fill();
      g.fillStyle = dark;
      g.beginPath();
      g.arc(-22, -4, 3, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#8a9aa8';
      g.lineWidth = 2;
      for (let x = -10; x <= 12; x += 7) {
        g.beginPath();
        g.arc(x, 0, 9, -0.9, 0.9);
        g.stroke();
      }
      break;
    }
    case 'sun': {
      g.fillStyle = gold;
      g.beginPath();
      g.arc(0, 0, 20, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.cos(a - 0.12) * 24, Math.sin(a - 0.12) * 24);
        g.lineTo(Math.cos(a) * (k % 2 ? 36 : 44), Math.sin(a) * (k % 2 ? 36 : 44));
        g.lineTo(Math.cos(a + 0.12) * 24, Math.sin(a + 0.12) * 24);
        g.fill();
      }
      g.fillStyle = '#b8862a';
      g.beginPath();
      g.arc(-7, -5, 3, 0, Math.PI * 2);
      g.arc(7, -5, 3, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#b8862a';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(0, 2, 9, 0.3, Math.PI - 0.3);
      g.stroke();
      break;
    }
    case 'heart': {
      g.fillStyle = '#b02a2a';
      g.beginPath();
      g.moveTo(0, 32);
      g.bezierCurveTo(-46, 2, -26, -40, 0, -16);
      g.bezierCurveTo(26, -40, 46, 2, 0, 32);
      g.fill();
      g.strokeStyle = '#3a6a2a';
      g.lineWidth = 3;
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.moveTo(sx * 30, 30);
        g.quadraticCurveTo(sx * 44, 10, sx * 40, -20);
        g.stroke();
        g.fillStyle = '#4a7a34';
        g.beginPath();
        g.ellipse(sx * 42, -4, 4, 8, sx * 0.4, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'star': {
      g.fillStyle = gold;
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
        const r = k % 2 ? 16 : 40;
        if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      g.fillStyle = cream;
      for (const [x, y] of [[-34, -30], [32, -26], [30, 30], [-30, 28]] as [number, number][]) {
        g.beginPath();
        g.arc(x, y, 3, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'key': {
      g.save();
      g.rotate(-0.7);
      g.strokeStyle = gold;
      g.lineWidth = 8;
      g.beginPath();
      g.arc(0, -26, 13, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = gold;
      g.fillRect(-4, -14, 8, 50);
      g.fillRect(4, 22, 14, 7);
      g.fillRect(4, 32, 10, 6);
      g.restore();
      break;
    }
    case 'wheel': {
      g.strokeStyle = '#c89050';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(0, 0, 34, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 4;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * 32, Math.sin(a) * 32);
        g.stroke();
      }
      g.fillStyle = dark;
      g.beginPath();
      g.arc(0, 0, 8, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = silver;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 38, 0, Math.PI * 2);
      g.stroke();
      break;
    }
    case 'tree': {
      g.fillStyle = '#6a4424';
      g.fillRect(-5, 0, 10, 36);
      g.fillStyle = '#3e7a30';
      g.beginPath();
      g.arc(0, -12, 26, 0, Math.PI * 2);
      g.arc(-20, 2, 15, 0, Math.PI * 2);
      g.arc(20, 2, 15, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c83a2a';
      for (const [x, y] of [[-10, -18], [12, -8], [-18, 4], [4, -28], [20, 6]] as [number, number][]) {
        g.beginPath();
        g.arc(x, y, 4, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'wheat': {
      g.strokeStyle = gold;
      g.fillStyle = gold;
      g.lineWidth = 3;
      for (const a of [-0.35, 0, 0.35]) {
        g.save();
        g.rotate(a);
        g.beginPath();
        g.moveTo(0, 40);
        g.lineTo(0, -10);
        g.stroke();
        for (let k = 0; k < 5; k++) {
          const y = -12 - k * 8;
          g.beginPath();
          g.ellipse(-5, y, 3.5, 6, -0.5, 0, Math.PI * 2);
          g.ellipse(5, y, 3.5, 6, 0.5, 0, Math.PI * 2);
          g.fill();
        }
        g.beginPath();
        g.ellipse(0, -54, 3, 6, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.fillStyle = '#a02a22';
      g.fillRect(-12, 18, 24, 6);
      break;
    }
  }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

// ───────────────────────── Laub-Textur (Efeu) ─────────────────────────

function leafTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32(4711);
  // mehrere Efeublätter (fünflappig) – Tönung kommt per Vertex-Farbe
  const leaves = 9;
  for (let i = 0; i < leaves; i++) {
    const x = 18 + rnd() * (S - 36), y = 18 + rnd() * (S - 36);
    const r = 13 + rnd() * 9;
    const a = rnd() * Math.PI * 2;
    const v = 0.72 + rnd() * 0.28;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = `rgb(${Math.round(200 * v)},${Math.round(235 * v)},${Math.round(190 * v)})`;
    g.beginPath();
    for (let k = 0; k <= 5; k++) {
      const ang = -Math.PI / 2 + (k / 5) * Math.PI * 2;
      const rr = k % 5 === 0 ? r : r * (0.75 + (k % 2) * 0.25);
      const ax = Math.cos(ang) * rr, ay = Math.sin(ang) * rr;
      if (k === 0) g.moveTo(0, r * 0.25);
      g.quadraticCurveTo(Math.cos(ang - 0.6) * rr * 0.9, Math.sin(ang - 0.6) * rr * 0.9, ax, ay);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(60,90,50,0.6)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 5; k++) {
      const ang = -Math.PI / 2 + (k / 5) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(ang) * r * 0.7, Math.sin(ang) * r * 0.7);
      g.stroke();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function wispTexture(): THREE.CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
