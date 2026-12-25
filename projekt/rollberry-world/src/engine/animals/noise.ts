export { mulberry32 } from '../../core/math';

const h3 = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const s = (t: number): number => t * t * (3 - 2 * t);

/** Wertrauschen im Raum, 0…1 */
export function noise3(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = s(x - X), v = s(y - Y), w = s(z - Z);
  const l = (a: number, b: number, t: number): number => a + (b - a) * t;
  return l(
    l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v),
    w,
  );
}

/** zwei Oktaven, 0…1 */
export const fbm3 = (x: number, y: number, z: number): number => (noise3(x, y, z) * 2 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1)) / 3;
