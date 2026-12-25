/**
 * Nachtfaktor ohne three.js-Abhängigkeit (kann auch von reiner Spiellogik, z. B. systems/time.ts,
 * importiert oder 1:1 übernommen werden): 0 = Tag, 1 = Nacht, weiche Dämmerung 5:00–7:00 und 19:00–21:00.
 */
function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function nightFactorAt(minute: number): number {
  const m = ((minute % 1440) + 1440) % 1440;
  if (m < 720) return 1 - smooth(300, 420, m);
  return smooth(1140, 1260, m);
}
