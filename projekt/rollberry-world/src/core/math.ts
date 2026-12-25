export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

/** Winkel auf (-π, π] normalisieren */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

/** Winkel a gleichmäßig in Richtung b bewegen */
export function approachAngle(a: number, b: number, maxStep: number): number {
  const d = wrapAngle(b - a);
  if (Math.abs(d) <= maxStep) return b;
  return a + Math.sign(d) * maxStep;
}

export function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  const d = wrapAngle(b - a);
  return a + d * (1 - Math.exp(-lambda * dt));
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

/** Deterministischer Zufallsgenerator (mulberry32) */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ganzzahl-Hash zweier Koordinaten → [0,1) */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Abstand Punkt–Strecke in 2D, plus Parameter t */
export function pointSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { d: number; t: number; x: number; z: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
  t = clamp(t, 0, 1);
  const x = ax + vx * t;
  const z = az + vz * t;
  return { d: Math.hypot(px - x, pz - z), t, x, z };
}

/** Abstand eines Punktes zu einer Polylinie; liefert auch den Bogenlängen-Parameter */
export function pointPolyline(px: number, pz: number, pts: readonly (readonly [number, number])[]): { d: number; s: number; x: number; z: number; seg: number } {
  let best = { d: Infinity, s: 0, x: 0, z: 0, seg: 0 };
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const r = pointSegment(px, pz, ax, az, bx, bz);
    if (r.d < best.d) best = { d: r.d, s: acc + r.t * len, x: r.x, z: r.z, seg: i };
    acc += len;
  }
  return best;
}

/**
 * Nur der Abstand eines Punktes zu einer Polylinie – ohne Zwischenobjekte (heißer Pfad beim Erzeugen der Welt:
 * Gelände-, Boden- und Pflanzenraster fragen Straßen und Fluss für zehntausende Punkte ab).
 * `limit`: Abbruch, sobald feststeht, dass der Abstand nicht unter `limit` fällt, ist nicht nötig – Segmente werden
 * aber übersprungen, wenn ihr Achsenabstand schon größer ist als der bisher beste Wert.
 */
export function polylineDistance(px: number, pz: number, pts: readonly (readonly [number, number])[]): number {
  let best2 = Infinity;
  for (let i = 0, n = pts.length - 1; i < n; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const ax = a[0], az = a[1], bx = b[0], bz = b[1];
    // grobe Vorprüfung über die Segment-Box
    const minX = ax < bx ? ax : bx, maxX = ax < bx ? bx : ax;
    const minZ = az < bz ? az : bz, maxZ = az < bz ? bz : az;
    const ox = px < minX ? minX - px : px > maxX ? px - maxX : 0;
    const oz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
    if (ox * ox + oz * oz >= best2) continue;
    const vx = bx - ax, vz = bz - az;
    const l2 = vx * vx + vz * vz;
    let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < best2) best2 = d2;
  }
  return Math.sqrt(best2);
}

/** Achsenparallele Box einer Polylinie (für schnelle Vorprüfungen) */
export function polylineBounds(pts: readonly (readonly [number, number])[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

/** Richtung (yaw), sodass lokale +Z-Achse von (fx,fz) nach (tx,tz) zeigt */
export function yawTowards(fx: number, fz: number, tx: number, tz: number): number {
  return Math.atan2(tx - fx, tz - fz);
}

export function formatTime(minute: number): string {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}
