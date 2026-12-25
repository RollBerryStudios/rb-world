import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createMaterialLibrary } from '../src/engine/builders/materials';
import { b2mats } from '../src/engine/builders/b2_kit';
import * as G from '../src/engine/builders/goods';

/** Schaubühne der Kleinteile: ?set=pots|cloth|food|plants   &cols=   &zoom= */
const P = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const mats = createMaterialLibrary();
const b2 = b2mats(mats);
const pm = new THREE.PMREMGenerator(renderer);
const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
type Item = [THREE.BufferGeometry, THREE.Material, number?];
const V = mats.vertexColor, L = b2.gloss, F = b2.fabricVC, W = b2.woodDS, leaf = b2.leaf;
const SETS: Record<string, () => Item[]> = {
  pots: () => [
    [G.pot('pitcher', '#b86a3a'), L], [G.pot('pitcher', '#3a5a8a', '#e8e0cc'), L], [G.pot('crock', '#8a5a3a'), L], [G.pot('bowl', '#d8cdb8', '#3a5a8a'), L], [G.pot('plate', '#ddd3be', '#3a5a8a'), L],
    [G.pot('vase', '#e8e4dc', '#5a7a9a'), L], [G.pot('basin', '#d8d0c0', '#7a8a6a'), L], [G.pot('urn', '#7a5a44', '#c8a050'), L], [G.pot('potted', '#b8643a'), L], [G.bottle(0, '#2a4a2a', true), L, 0.3], [G.bottle(1, '#7a2020', false), L, 0.3], [G.bottle(2, '#8a5a20', true), L, 0.3],
    [G.jar('#c83a3a', 'cloth', '#d8c8a0'), L, 0.09], [G.jar('#d8a030', 'cork', '#a07850'), L, 0.09], [G.jar('#3a8a4a', 'cloth', '#8a3a3a'), L, 0.09], [G.tankard('wood'), V], [G.tankard('pewter'), b2.metal], [G.candleGeo(0.018, 0.14, 1), V], [G.candleGeo(0.035, 0.16, 2), V], [G.bookGeo(0.05, 0.3, 0.3, '#6a2a22', '#3a2a1a', 1), V], [G.bookGeo(0.07, 0.27, 0.3, '#2a3a5a', '#7a2a22', 2), V], [G.openBookGeo(), V],
  ],
  cloth: () => [
    [G.tableclothGeo(1.8, 0.9, 0.24, '#ece6d8', '#a83a32', '#a83a32'), F], [G.tableclothGeo(1.6, 0.8, 0.3, '#5a2232', '#c8a040'), F], [G.drapeGeo(0.5, 1.5, 4, 0.045, '#2a4a7a', { tie: 0.62, side: 1, trim: '#d8b040' }), F], [G.drapeGeo(0.9, 1.6, 2, 0.03, '#7a2a2a', { border: '#d8b040', tail: 0.25 }), F],
    [G.pillowGeo(0.6, 0.18, 0.38, '#f2ece0'), F], [G.quiltGeo(1.0, 1.35, 0.26, '#8a3a3a', '#a85a4a', '#efe6d2'), F], [G.sackGeo(1, false, '#c8b08a'), F], [G.sackGeo(2, false, '#b89a70'), F], [G.sackGeo(3, true, '#c8b08a'), F], [G.sackGeo(4, true, '#c8b08a', '#7a4a2a'), F],
  ],
  food: () => [
    ...(['loaf', 'roll', 'cheese', 'wheel', 'sausage', 'ham', 'apple', 'pear', 'cabbage', 'carrot', 'pumpkin', 'onion', 'garlic', 'fish', 'egg', 'turnip'] as G.Food[]).map((k): Item => [G.foodGeo(k, 0), k === 'apple' || k === 'fish' ? L : V]),
  ],
  plants: () => [
    ...G.HERBS.map((h): Item => [G.herbGeo(h, 0.36, 1), leaf]), [G.wickerGeo(0.2, 0.29, 0.3, '#c49a5e', true), W], [G.wickerGeo(0.12, 0.2, 0.11), W], [G.wickerGeo(0.13, 0.18, 0.17, '#a87c48'), W],
  ],
};
const items = (SETS[P.get('set') ?? 'pots'] ?? SETS.pots)();
const only = P.get('only');
const list = only ? [items[Number(only)]] : items;
const cols = Number(P.get('cols') ?? Math.ceil(Math.sqrt(list.length * 1.6)));
const rows = Math.ceil(list.length / cols);
const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50);
const scenes = list.map(([g, m, s]) => {
  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#6a665e');
  sc.environment = env;
  sc.environmentIntensity = 0.5;
  const mesh = new THREE.Mesh(g, m);
  mesh.scale.setScalar(s ?? 1);
  mesh.castShadow = mesh.receiveShadow = true;
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2).map((_, i) => { const p = g.getAttribute('position'), k = i >> 1; return i % 2 ? p.getY(k) * 1.3 + p.getZ(k) * 0.4 : p.getX(k) * 1.3 + p.getZ(k); }), 2));
  sc.add(mesh);
  const box = new THREE.Box3().setFromObject(mesh), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
  const sun = new THREE.DirectionalLight('#fff0d8', 2.4);
  sun.position.set(c.x + r * 2, c.y + r * 3, c.z + r * 3);
  sun.target.position.copy(c);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -r * 1.4, right: r * 1.4, top: r * 1.4, bottom: -r * 1.4, near: r * 0.5, far: r * 9 });
  sun.shadow.normalBias = r * 0.01;
  sc.add(sun, sun.target, new THREE.HemisphereLight('#dfe8f4', '#6a5a48', 0.9));
  return { sc, c, r, tris: (g.index ? g.index.count : g.getAttribute('position').count) / 3 };
});
void mats.ready.then(() => {
  const w = innerWidth / cols, h = innerHeight / rows, a = Number(P.get('angle') ?? 0.5);
  renderer.setScissorTest(true);
  const draw = (): void => scenes.forEach((s, i) => {
    const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    cam.aspect = w / h;
    const d = (s.r * 2.35) / Number(P.get('zoom') ?? 1) / Math.min(1, cam.aspect);
    cam.position.set(s.c.x + Math.sin(a) * d * 1.9, s.c.y + d * 0.9, s.c.z + Math.cos(a) * d * 1.9);
    cam.lookAt(s.c);
    cam.updateProjectionMatrix();
    renderer.render(s.sc, cam);
  });
  draw();
  requestAnimationFrame(() => { draw(); (window as unknown as { __ready: boolean }).__ready = true; });
  console.log('[goods]', scenes.map((s) => s.tris).join(' '));
});
