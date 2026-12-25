import * as THREE from 'three';
import { mulberry32 } from '../src/core/math';
import { buildImpostorAtlas, createImpostorMaterial } from '../src/engine/nature/impostor';
import { LEAF_ALPHA, leafAtlas, leafTexture } from '../src/engine/nature/leaves';
import { birchTree, bushGeometry, firTree, oakTree, rockGeometry, type TreeGeo } from '../src/engine/nature/plants';
import { natureUniforms } from '../src/engine/nature/uniforms';
import { createVegMaterials } from '../src/engine/nature/vegmat';

/**
 * Dev-Ansicht einzelner Pflanzen.
 * URL: ?kind=oak|fir|birch|bush &lod=fine|lod0|lod1|imp|all &zoom=1 &ty=… &angle=0.6 (Sonnenwinkel) &grove=1
 */
const P = new URLSearchParams(location.search);
const kind = P.get('kind') ?? 'oak';
const lod = P.get('lod') ?? 'fine';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9cbe8');
const sun = new THREE.DirectionalLight('#fff0d4', 3.1);
const ang = Number(P.get('angle') ?? 0.9);
sun.position.set(Math.sin(ang) * 30, 26, Math.cos(ang) * 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
scene.add(sun, new THREE.HemisphereLight('#bcd8f4', '#6d6a48', 1.5));
natureUniforms.uSunDir.value.copy(sun.position).normalize();
natureUniforms.uSunColor.value.set('#fff0d4').multiplyScalar(3.1);
natureUniforms.uHemiSky.value.set('#bcd8f4').multiplyScalar(1.5);
natureUniforms.uHemiGround.value.set('#6d6a48').multiplyScalar(1.5);
const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#6d9446' }));
ground.receiveShadow = true;
scene.add(ground);

const mats = createVegMaterials({ key: 'tree', amp: 0.2, freq: 0.85, flutter: 0.04, noFlip: true, translucency: 0.3 }, { map: leafTexture(), alphaTest: LEAF_ALPHA, side: THREE.DoubleSide });
const make = { oak: oakTree, fir: firTree, birch: birchTree };
const t0 = performance.now();
const items: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
const push = (t: TreeGeo) => {
  const at = () => {
    const a = buildImpostorAtlas([t.fine], 128, 256, 1, leafAtlas());
    const g = a.geometries[0];
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
    return { geo: g, mat: createImpostorMaterial(a, 0.3) as THREE.Material };
  };
  if (lod === 'all') items.push({ geo: t.fine, mat: mats.material }, { geo: t.lod0, mat: mats.material }, { geo: t.lod1, mat: mats.material }, at());
  else if (lod === 'imp') items.push(at());
  else items.push({ geo: t[lod as 'fine' | 'lod0' | 'lod1'], mat: mats.material });
};
if (kind === 'bush') {
  for (const s of [1, 2, 3]) items.push({ geo: bushGeometry(s, 1), mat: mats.material });
  items.push({ geo: bushGeometry(1, 0), mat: mats.material });
} else if (kind === 'rock') {
  const stone = createVegMaterials({ key: 'rock', amp: 0, stone: true }, {}).material;
  for (const [s, big, d] of [[3, true, 8], [8, true, 8], [3, true, 3], [5, false, 2]] as const) items.push({ geo: rockGeometry(s, big, d), mat: stone });
} else if (lod === 'all') push(make[kind as 'oak'](1));
else for (const s of [1, 2, 3]) push(make[kind as 'oak'](s));
const gap = kind === 'bush' || kind === 'rock' ? 2.6 : kind === 'oak' ? 9 : 6.5;
if (P.has('grove')) {
  const rnd = mulberry32(5);
  const all = [oakTree(1), oakTree(2), firTree(1), firTree(2), birchTree(1), birchTree(2)];
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Mesh(all[Math.floor(rnd() * 6)][i < 14 ? 'fine' : 'lod0'], mats.material);
    m.position.set((rnd() - 0.5) * 44, 0, -4 - i * 1.0 + rnd() * 3);
    m.rotation.y = rnd() * 6;
    m.castShadow = m.receiveShadow = true;
    m.customDepthMaterial = mats.depth;
    scene.add(m);
  }
} else {
  items.forEach((it, i) => {
    const m = new THREE.Mesh(it.geo, it.mat);
    m.position.x = (i - (items.length - 1) / 2) * gap;
    m.castShadow = m.receiveShadow = it.mat === mats.material;
    m.customDepthMaterial = mats.depth;
    scene.add(m);
  });
}
console.log('Aufbau ms', Math.round(performance.now() - t0), items.map((i) => (i.geo.index!.count / 3) + 'D/' + i.geo.getAttribute('position').count).join(' '));
const zoom = Number(P.get('zoom') ?? 1);
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 400);
const ty = Number(P.get('ty') ?? (kind === 'bush' || kind === 'rock' ? 0.5 : 4.2));
cam.position.set(0, ty + (kind === 'bush' || kind === 'rock' ? 0.8 : -1), (kind === 'bush' || kind === 'rock' ? 9 : 26) / zoom);
cam.lookAt(0, ty, 0);
let n = 0;
renderer.setAnimationLoop((ms) => {
  natureUniforms.uTime.value = ms / 1000;
  renderer.render(scene, cam);
  if (++n === 3) (window as unknown as { __ready: boolean }).__ready = true;
});
