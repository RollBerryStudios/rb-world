import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_tracks = { status: 'active', stage: 'read', journal: [] }; window.__game.world.syncState(s); });
await t.time(12 * 60); await t.frames(20);
const r = await t.g(() => {
  const a = window.__game.world.active; const o = a.built.handles['chk.mouth_tracks_boots']; const out = { pos: [o.position.x, o.position.y, o.position.z, o.rotation.y].map((v) => +v.toFixed(3)), dy: [] };
  o.updateMatrixWorld(true);
  o.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position; const v = new m.position.constructor(); for (let i = 0; i < p.count; i += 11) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); out.dy.push([+v.x.toFixed(2), +v.z.toFixed(2), +(v.y - a.groundAt(v.x, v.z)).toFixed(3)]); } });
  const g = (x, z) => +a.groundAt(x, z).toFixed(3);
  out.ground = [g(-40.6, -85.6), g(-40.6 - 0.416 * 0.5, -85.6 - 0.909 * 0.5), g(-40.6 + 0.416 * 0.5, -85.6 + 0.909 * 0.5), g(-40.6 + 0.416 * 3, -85.6 + 0.909 * 3)];
  return out;
});
t.log(JSON.stringify(r.pos), JSON.stringify(r.ground));
t.log(JSON.stringify(r.dy.slice(0, 40)));
const ds = r.dy.map((d) => d[2]); t.log('dy min/max', Math.min(...ds), Math.max(...ds), 'n', ds.length);
await t.done();
