import * as THREE from 'three';
import type { Field, P3 } from '../animals/implicit';
import { hash3, v3, type MeshBuilder, type RGB, type SkinW } from '../character/meshBuilder';

/**
 * Werkzeuge für geformte Köpfe (Goblins, Schädel): Punkte, Haare, Hüte, Farbe und Narben auf die Oberfläche setzen.
 * Kopfmaß: Meter eines Menschenkopfs (0,235 m hoch), Ursprung Kopfmitte, +Z vorn; `k` skaliert auf die Figur.
 */
export interface HeadSurface {
  c: THREE.Vector3;
  k: number;
  field: Field;
}

export const world = (H: HeadSurface, p: P3): THREE.Vector3 => v3(H.c.x + p[0] * H.k, H.c.y + p[1] * H.k, H.c.z + p[2] * H.k);

/** Punkt und Normale auf dem Schädel in Richtung (th um die Hochachse, ph ab Scheitel), um `lift` (Kopfmaß) angehoben */
export function onSkull(H: HeadSurface, th: number, ph: number, lift: number): { p: THREE.Vector3; n: THREE.Vector3 } {
  const s = Math.sin(ph);
  return onDir(H, [s * Math.sin(th), Math.cos(ph), s * Math.cos(th)], lift);
}

const ORIGIN: P3 = [0, 0.022, -0.02];
/** Punkt und Normale von `o` aus in Richtung `d` */
export function onDir(H: HeadSurface, d: P3, lift: number, o: P3 = ORIGIN): { p: THREE.Vector3; n: THREE.Vector3 } {
  const l = Math.hypot(...d);
  const u: P3 = [d[0] / l, d[1] / l, d[2] / l];
  const q = H.field.hit([o[0] + u[0] * 0.24, o[1] + u[1] * 0.24, o[2] + u[2] * 0.24], [-u[0], -u[1], -u[2]], 0.24);
  const n: P3 = [0, 0, 0];
  H.field.normal(q[0], q[1], q[2], 0.0025, n);
  return { p: world(H, [q[0] + n[0] * lift, q[1] + n[1] * lift, q[2] + n[2] * lift]), n: v3(...n) };
}

/** Streifen auf der Haut (Farbe, Narben): schmales Band durch mehrere Punkte, an den Enden spitz */
export function stripe(mb: MeshBuilder, H: HeadSurface, dirs: P3[], w: number, col: RGB, skin: SkinW, n: number, lift: number, bulge = 0): void {
  const curve = new THREE.CatmullRomCurve3(dirs.map((d) => v3(...d)));
  const P: THREE.Vector3[] = [], N: THREE.Vector3[] = [], S: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const d = curve.getPoint(i / n);
    const h = onDir(H, [d.x, d.y, d.z], lift, [0, -0.01, 0.01]);
    P.push(h.p);
    N.push(h.n);
  }
  for (let i = 0; i <= n; i++) S.push(new THREE.Vector3().subVectors(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]).cross(N[i]).normalize());
  mb.grid(n + 1, 3, false, (i, j, o) => {
    const t = i / n;
    const ww = w * H.k * Math.pow(Math.sin((0.04 + 0.92 * t) * Math.PI), 0.45) * (0.85 + 0.3 * hash3(i, w * 1e4, 2));
    return o.copy(P[i]).addScaledVector(S[i], (j - 1) * ww).addScaledVector(N[i], (j === 1 ? bulge : -0.0004) * H.k);
  }, { color: col, skin, normal: (i, _j, o) => o.copy(N[i]), jitter: 0.12, facing: N[Math.floor(n / 2)] });
}
