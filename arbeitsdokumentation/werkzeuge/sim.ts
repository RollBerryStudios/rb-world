// Tageslauf mit der echten Bewegungslogik (NpcManager.think) ohne Bild: kommt jeder an, steht jemand in jemandem?
import * as THREE from '../proj/rollberry-world/node_modules/three';
import { NPCS } from '../proj/rollberry-world/src/data/npcs';
import { defaultAppearance } from '../proj/rollberry-world/src/data/races';
import { EICHENFURT } from '../proj/rollberry-world/src/data/world/eichenfurt';
import { NpcManager } from '../proj/rollberry-world/src/engine/npcs';
import { createNewGame } from '../proj/rollberry-world/src/systems/newgame';
import { CollisionWorld } from '../proj/rollberry-world/src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../proj/rollberry-world/src/world/footprints';
import { buildRegionNavGraph } from '../proj/rollberry-world/src/world/navigation';
const EXT = 'eichenfurt.exterior';
const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const nav = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
const world = { scene: new THREE.Scene(), nav, hf: { walkHeightAt: () => 0 }, trackShadowCaster() {}, untrackShadowCaster() {} };
const mgr = new NpcManager(world as never);
const state = createNewGame({ name: 'Sim', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 's', now: '2026-01-01T00:00:00.000Z' });
state.world.minute = 0;
mgr.snapAll(state);
const pos = new THREE.Vector3(9999, 0, 9999);
const hm = (m: number) => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const dt = 0.25; // Sekunden; eine Spielminute dauert eine Sekunde
const log: Record<string, string[]> = {};
const last: Record<string, string> = {};
let minD = 99, who = '';
const t0 = Date.now();
for (let step = 0; step < (2 * 1440) / dt; step++) {
  state.world.minute = (step * dt) % 1440; // zwei Tage: der zweite beginnt nicht mehr mit dem Startaufbau
  mgr.update(dt, state, 'nirgends', pos, true);
  if (step % 8 === 0 && step * dt >= 1440) {
    for (const n of mgr.list) {
      if (!n.present) continue;
      const key = n.walking ? '~' : n.node;
      if (last[n.def.id] !== key) { (log[n.def.id] ??= []).push(`${hm(state.world.minute)} ${key}`); last[n.def.id] = key; }
    }
    for (let i = 0; i < mgr.list.length; i++) for (let j = i + 1; j < mgr.list.length; j++) {
      const a = mgr.list[i], b = mgr.list[j];
      if (!a.present || !b.present || a.area !== b.area || a.area === 'offstage' || a.walking || b.walking) continue;
      if (a.activity === 'sleep' && b.activity === 'sleep') continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minD) { minD = d; who = `${hm(state.world.minute)} ${a.def.id}@${a.node} / ${b.def.id}@${b.node}`; }
    }
  }
}
console.log('Rechenzeit', ((Date.now() - t0) / 1000).toFixed(1), 's; kleinster Abstand zweier stehender Figuren', minD.toFixed(2), 'm', who);
const only = process.argv.slice(2);
for (const [id, l] of Object.entries(log)) if (!only.length || only.includes(id)) console.log(id.padEnd(9), l.join(' | ').slice(0, 900));
