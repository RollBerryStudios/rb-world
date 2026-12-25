import * as THREE from 'three';
import { animalForm } from '../src/engine/animals/models';
import { AnimalRig } from '../src/engine/animals/rig';
import type { AnimalKind } from '../src/engine/animals/models';

/** Dev-Ansicht der Tiere. URL: ?kind=horse|sheep|fox|chicken &way=0.3 &walk=1 &graze=0 &look=0 &far=1 &zoom=1 &yaw=0.8 */
const P = new URLSearchParams(location.search);
const num = (k: string, d: number): number => Number(P.get(k) ?? d);
const kind = (P.get('kind') ?? 'horse') as AnimalKind;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9cbe8');
const sun = new THREE.DirectionalLight('#fff0d4', 3.1);
sun.position.set(6, 9, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 });
sun.shadow.normalBias = 0.02;
scene.add(sun, new THREE.HemisphereLight('#bcd8f4', '#6d6a48', 1.5));
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#6d9446' }));
ground.receiveShadow = true;
scene.add(ground);
const t0 = performance.now();
const form = animalForm(kind);
const ms = performance.now() - t0;
const size = { horse: 2.5, sheep: 1.15, fox: 1.15, chicken: 0.5 }[kind];
for (let i = 0; i < 3; i++) {
  const rig = new AnimalRig(kind, num('coat', 0) + i);
  while (!rig.prepare(Infinity));
  rig.setFar(num('far', 0) > 0);
  rig.root.position.set((i - 1) * size * 1.02, 0, 0);
  rig.root.rotation.y = num('yaw', 0.9) + num('spread', 0) * i;
  rig.pose({ way: num('way', 0) + i * num('dway', 0), walk: num('walk', 0), graze: num('graze', 0), look: num('look', 0), time: 1 });
  scene.add(rig.root);
}
const cam = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.05, 100);
const d = (size * 3.4) / num('zoom', 1);
cam.position.set(num('cx', 0) * size, size * num('h', 0.62), d);
cam.lookAt(num('cx', 0) * size, size * num('ty', 0.4), 0);
renderer.render(scene, cam);
document.title = `ready ${kind} near ${form.near.idx.length / 3} far ${form.far.idx.length / 3} tris, ${form.near.pos.length / 3} verts, ${ms.toFixed(0)} ms`;
