import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DialogCamera, type DialogSubject } from '../src/engine/dialogCamera';

/**
 * Gesprächskamera (Version 2.19): weicht bei kleinem Gegenüber zur Seite aus und meidet umstehende Figuren.
 * Geprüft wird über die gewählte Einstellung (Seite, Variante) – ohne Renderer.
 */
const subject = (x: number, z: number, head: number): DialogSubject => {
  const root = new THREE.Object3D();
  root.position.set(x, 0, z);
  root.updateMatrixWorld(true);
  return { root, getHeadWorldPos: (out) => out.set(x, head, z), dims: { height: head + 0.12, eyeHeight: head } };
};

/** Kameraort der Sprecher-Einstellung „npc“ nach dem Start (über die privaten Helfer, wie sie die Kamera selbst nutzt) */
function cameraPos(cam: DialogCamera): THREE.Vector3 {
  const c = cam as unknown as { shot(s: string, v: number): unknown; place(p: unknown, out: THREE.Vector3): THREE.Vector3; safeguard(p: THREE.Vector3): number; variant: Record<string, number> };
  const pos = c.place(c.shot('npc', c.variant.npc), new THREE.Vector3());
  c.safeguard(pos);
  return pos;
}

describe('Gesprächskamera', () => {
  it('kleines Gegenüber: Kamera rückt weiter zur Seite und tiefer als bei gleich großem Gegenüber', () => {
    const player = subject(0, 0, 1.62);
    const tall = new DialogCamera();
    tall.begin(player, subject(0, 1.5, 1.62), { collision: null });
    const small = new DialogCamera();
    small.begin(player, subject(0, 1.5, 0.92), { collision: null });
    const a = cameraPos(tall);
    const b = cameraPos(small);
    expect(Math.abs(b.x)).toBeGreaterThan(Math.abs(a.x) + 0.25);
    // Abstand unter den Kopf der Spielfigur: beim kleinen Gegenüber deutlich größer
    expect(1.62 - b.y).toBeGreaterThan(1.62 - a.y + 0.2);
  });

  it('Umstehende: steht jemand dort, wo die Kamera stehen würde, wählt sie eine andere Einstellung', () => {
    const player = subject(0, 0, 1.62);
    const npc = subject(0, 1.5, 1.62);
    const free = new DialogCamera();
    free.begin(player, npc, { collision: null });
    const at = cameraPos(free);
    const crowded = new DialogCamera();
    crowded.begin(player, npc, { collision: null, bystanders: [{ x: at.x, y: 1.62, z: at.z }] });
    const moved = cameraPos(crowded);
    expect(Math.hypot(moved.x - at.x, moved.z - at.z)).toBeGreaterThan(0.6);
    const info = crowded.debugInfo;
    expect(info.side !== free.debugInfo.side || info.variant !== free.debugInfo.variant).toBe(true);
  });

  it('Umstehende zwischen Kamera und Gesicht kosten mehr als freie Sicht', () => {
    const player = subject(0, 0, 1.62);
    const npc = subject(0, 1.5, 1.62);
    const cam = new DialogCamera();
    cam.begin(player, npc, { collision: null });
    const at = cameraPos(cam);
    // jemand auf halber Strecke zwischen Kamera und Gesicht
    const mid = { x: (at.x + 0) / 2, y: 1.7, z: (at.z + 1.5) / 2 };
    const blocked = new DialogCamera();
    blocked.begin(player, npc, { collision: null, bystanders: [mid] });
    const pos = cameraPos(blocked);
    // die Strecke von der neuen Kamera zum Gesicht führt nicht mehr dicht an der Figur vorbei
    const vx = 0 - pos.x, vz = 1.5 - pos.z;
    const t = THREE.MathUtils.clamp(((mid.x - pos.x) * vx + (mid.z - pos.z) * vz) / (vx * vx + vz * vz), 0, 1);
    expect(Math.hypot(mid.x - (pos.x + vx * t), mid.z - (pos.z + vz * t))).toBeGreaterThan(0.35);
  });

  it('Sichtfeld: nach dem Gespräch steht es wieder auf dem Ausgangswert – auch wenn das Ende ohne Kamera gemeldet wird', () => {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.set(0, 1.6, -4);
    const cam = new DialogCamera();
    cam.begin(subject(0, 0, 1.62), subject(0, 1.5, 1.62), { collision: null });
    for (let i = 0; i < 30; i++) cam.update(0.1, camera);
    expect(camera.fov).toBeLessThan(50); // enges Gesprächs-Sichtfeld
    // Ende über den Zeitgeber: finish() ohne Kamera (z. B. bei sehr niedriger Bildrate)
    (cam as unknown as { finish(c: THREE.PerspectiveCamera | null): void }).finish(null);
    expect(camera.fov).toBeCloseTo(60, 5);
    // ein zweites Gespräch geht wieder vom vollen Sichtfeld aus
    cam.begin(subject(0, 0, 1.62), subject(0, 1.5, 1.62), { collision: null });
    for (let i = 0; i < 30; i++) cam.update(0.1, camera);
    const second = camera.fov;
    (cam as unknown as { finish(c: THREE.PerspectiveCamera | null): void }).finish(null);
    cam.begin(subject(0, 0, 1.62), subject(0, 1.5, 1.62), { collision: null });
    for (let i = 0; i < 30; i++) cam.update(0.1, camera);
    expect(camera.fov).toBeCloseTo(second, 3);
  });

  it('Das Bild behält sein Seitenverhältnis (Version 3.0: war in jedem Gespräch in die Breite gezogen)', () => {
    const cam = new DialogCamera();
    cam.begin(subject(0, 0, 1.62), subject(0, 1.5, 1.62), { collision: null });
    const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    for (let i = 0; i < 90; i++) cam.update(1 / 60, c);
    expect(c.view?.enabled).toBe(true); // der Versatz für den Textkasten ist aktiv …
    expect(c.aspect).toBeCloseTo(16 / 9, 6);
    // … und Kreise bleiben rund: Verhältnis der Brennweiten in x und y
    expect(c.projectionMatrix.elements[5] / c.projectionMatrix.elements[0]).toBeCloseTo(16 / 9, 5);
  });

  it('Ein Pferd mit eigenem Radius hält die Kamera weiter ab als ein Mensch', () => {
    const player = subject(0, 0, 1.62);
    const npc = subject(0, 1.5, 1.62);
    const free = new DialogCamera();
    free.begin(player, npc, { collision: null });
    const at = cameraPos(free);
    // Rumpfmitte einen Meter neben dem Kameraplatz: ein Mensch stört dort nicht, ein Pferd steht mitten im Bild
    const spot = { x: at.x + Math.sign(at.x) * 0.95, y: 1.7, z: at.z };
    const horse = new DialogCamera();
    horse.begin(player, npc, { collision: null, bystanders: [{ ...spot, r: 0.95 }] });
    const p = cameraPos(horse);
    expect(Math.hypot(p.x - spot.x, p.z - spot.z)).toBeGreaterThan(1.3);
  });
});
