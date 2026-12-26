import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MonsterModelKind } from '../../data/types';
import type { CreatureSfxId } from '../audio';
import type { CreatureMarker } from './sim';

/**
 * Darstellung rund um die Kreaturen: Zeichen über dem Kopf (Ausrufe-/Fragezeichen, Note, Gesprächszeichen),
 * Spinnennetze und die Laute je Art. Gemeinsame Texturen/Geometrien, sparsam und ohne externe Assets.
 */

// ───────────────────────────── Zeichen über dem Kopf ─────────────────────────────

type MarkerKind = Exclude<CreatureMarker, 'none'>;

// Farben und Schrift wie die Oberfläche (ui/css/base.css)
const MARKER_FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const MARKER_STYLE: Record<MarkerKind, { glyph: string; fill: string; ink: string; font: string }> = {
  alert: { glyph: '!', fill: '#d8463b', ink: '#ffffff', font: `800 78px ${MARKER_FONT}` },
  question: { glyph: '?', fill: '#1b2430', ink: '#f2efe8', font: `800 70px ${MARKER_FONT}` },
  calm: { glyph: '♪', fill: '#1b2430', ink: '#f2efe8', font: `600 70px ${MARKER_FONT}` },
  parley: { glyph: '…', fill: '#1b2430', ink: '#f2efe8', font: `800 74px ${MARKER_FONT}` },
};

let markerMats: Record<MarkerKind, THREE.SpriteMaterial> | null = null;

function markerTexture(kind: MarkerKind): THREE.Texture {
  const s = MARKER_STYLE[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.beginPath();
  g.arc(64, 64, 46, 0, Math.PI * 2);
  g.fillStyle = s.fill;
  g.fill();
  g.font = s.font;
  g.textAlign = 'center';
  g.fillStyle = s.ink;
  // nach der gezeichneten Form ausrichten, nicht nach der Schriftlinie – so sitzt jedes Zeichen in der Mitte
  g.textBaseline = 'alphabetic';
  const m = g.measureText(s.glyph);
  const up = m.actualBoundingBoxAscent || 50, down = m.actualBoundingBoxDescent || 0;
  g.fillText(s.glyph, 64, 64 + (up - down) / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/** Gemeinsame Materialien der Zeichen (einmal erzeugt) */
export function markerMaterial(kind: MarkerKind): THREE.SpriteMaterial {
  if (!markerMats) {
    const mk = (k: MarkerKind) => new THREE.SpriteMaterial({ map: markerTexture(k), transparent: true, depthWrite: false, fog: false });
    markerMats = { alert: mk('alert'), question: mk('question'), calm: mk('calm'), parley: mk('parley') };
    for (const m of Object.values(markerMats)) m.name = 'creature-marker';
  }
  return markerMats[kind];
}

/** Zeichen-Sprite (unsichtbar, bis ein Zeichen gesetzt wird) */
export function createMarkerSprite(): THREE.Sprite {
  const s = new THREE.Sprite(markerMaterial('alert'));
  s.name = 'creature-marker';
  s.visible = false;
  s.renderOrder = 20;
  s.scale.setScalar(0.42);
  return s;
}

// ───────────────────────────── Spinnennetze ─────────────────────────────

let webGeo: THREE.BufferGeometry | null = null;
let webMat: THREE.MeshStandardMaterial | null = null;

function webTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  // feiner Schleier zwischen den Fäden
  const veil = g.createRadialGradient(128, 128, 10, 128, 128, 124);
  veil.addColorStop(0, 'rgba(235,235,225,0.22)');
  veil.addColorStop(1, 'rgba(235,235,225,0)');
  g.fillStyle = veil;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(246,246,238,0.95)';
  g.lineCap = 'round';
  const spokes = 11;
  const angs: number[] = [];
  for (let i = 0; i < spokes; i++) angs.push((i / spokes) * Math.PI * 2 + Math.sin(i * 2.3) * 0.12);
  g.lineWidth = 3.4;
  for (const a of angs) {
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(128 + Math.cos(a) * 124, 128 + Math.sin(a) * 124);
    g.stroke();
  }
  g.lineWidth = 2.3;
  for (let r = 14; r < 122; r += 9 + r * 0.06) {
    g.beginPath();
    angs.forEach((a, i) => {
      const rr = r * (0.92 + 0.08 * Math.sin(i * 1.7 + r));
      const x = 128 + Math.cos(a) * rr, y = 128 + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y);
      else g.quadraticCurveTo(128 + Math.cos(a - 0.3) * rr * 0.9, 128 + Math.sin(a - 0.3) * rr * 0.9, x, y);
    });
    g.closePath();
    g.stroke();
  }
  // Fetzen
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(230,230,220,0.5)';
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2, r0 = 20 + Math.random() * 90;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    g.lineTo(128 + Math.cos(a + 0.5) * (r0 + 14), 128 + Math.sin(a + 0.5) * (r0 + 14));
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ein Netz: schräg stehendes Tuch über einem klebrigen Bodenfleck (Radius r) */
export function createWebMesh(r: number, seed: number): THREE.Group {
  if (!webGeo || !webMat) {
    webGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    webMat = new THREE.MeshStandardMaterial({ map: webTexture(), transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false, emissive: new THREE.Color('#3a3a34') });
    webMat.name = 'creature-web';
  }
  const g = new THREE.Group();
  g.name = 'creature-web';
  const sheet = new THREE.Object3D();
  sheet.scale.set(r * 1.25, r * 1.05, 1);
  sheet.position.y = r * 0.95;
  sheet.rotation.set(-0.25, seed * Math.PI * 2, 0.15 * Math.sin(seed * 9));
  const floor = new THREE.Object3D();
  floor.rotation.x = -Math.PI / 2;
  floor.rotation.z = seed * 5;
  floor.position.y = 0.03;
  floor.scale.setScalar(r * 1.05);
  // Tuch und Bodenfleck in einer Geometrie: ein Zeichenaufruf je Netz statt zwei (eigene Geometrie → disposeWebMesh)
  const parts = [sheet, floor].map((o) => {
    o.updateMatrix();
    return webGeo!.clone().applyMatrix4(o.matrix);
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, webMat);
  for (const p of parts) p.dispose();
  g.add(mesh);
  return g;
}

/** Eigene Geometrie eines Netzes freigeben (nach dem Entfernen) */
export function disposeWebMesh(g: THREE.Object3D): void {
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
  });
}

// ───────────────────────────── Laute je Art ─────────────────────────────

export interface CreatureVoice {
  idle: CreatureSfxId[];
  notice: CreatureSfxId;
  touch: CreatureSfxId;
  flee: CreatureSfxId;
  /** Schritt-/Bewegungslaut beim Jagen (Skelette schlurfen) */
  move?: CreatureSfxId;
  pitch: number;
  /** Lautstärke der Art */
  gain: number;
}

const WOLF: CreatureVoice = { idle: ['growl'], notice: 'growl', touch: 'snarl', flee: 'yelp', pitch: 1, gain: 1 };
const GOBLIN: CreatureVoice = { idle: ['goblin_chatter'], notice: 'goblin_shout', touch: 'goblin_shout', flee: 'goblin_chatter', pitch: 1, gain: 0.9 };
const SKELETON: CreatureVoice = { idle: ['bone_creak'], notice: 'bone_creak', touch: 'bone_creak', flee: 'bone_rattle', move: 'shamble', pitch: 1, gain: 1 };
const SPIDER: CreatureVoice = { idle: ['skitter'], notice: 'hiss', touch: 'hiss', flee: 'skitter', move: 'skitter', pitch: 1, gain: 0.9 };

export const CREATURE_VOICE: Record<MonsterModelKind, CreatureVoice> = {
  wolf: WOLF,
  dire_wolf: { ...WOLF, pitch: 0.8, gain: 1.15 },
  worg: { ...WOLF, pitch: 0.72, gain: 1.15 },
  rat: { idle: ['squeak'], notice: 'squeak', touch: 'squeak', flee: 'squeak', pitch: 1.1, gain: 0.7 },
  spider_small: SPIDER,
  spider: { ...SPIDER, pitch: 0.7, gain: 1.1 },
  goblin: GOBLIN,
  goblin_archer: { ...GOBLIN, pitch: 1.08 },
  goblin_boss: { ...GOBLIN, pitch: 0.78, gain: 1.1 },
  skeleton: SKELETON,
  skeleton_archer: { ...SKELETON, pitch: 1.1 },
  skeleton_captain: { ...SKELETON, pitch: 0.8, gain: 1.15 },
};

/** Einfacher, reproduzierbarer Zufall (mulberry32) */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zahl aus einer Zeichenkette (Modell-Varianten je Exemplar) */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
