/**
 * Reine Hilfsfunktionen für Anzeige und Kamera (ohne three.js/DOM, getestet in tests/quickwins2).
 */

/**
 * Kompass aufgeräumt (gängige Praxis: das Ziel zählt, nicht jeder Ort): entdeckte Orte nur im Umkreis von 90 m,
 * höchstens die drei nächsten, keiner in derselben Richtung wie das Auftragsziel; außerhalb der Ortsgrenze.
 */
export function compassLocations(
  locs: readonly { name: string; pos: readonly [number, number]; radius: number }[],
  origin: { x: number; z: number },
  questYaw: number,
): { yaw: number; label: string; kind: 'location'; dist: number }[] {
  const out: { yaw: number; label: string; kind: 'location'; dist: number }[] = [];
  for (const l of locs) {
    const d = Math.hypot(l.pos[0] - origin.x, l.pos[1] - origin.z);
    if (d < l.radius || d > 90) continue;
    const yaw = Math.atan2(l.pos[0] - origin.x, l.pos[1] - origin.z);
    if (Number.isFinite(questYaw)) {
      let dy = Math.abs(yaw - questYaw) % (Math.PI * 2);
      if (dy > Math.PI) dy = Math.PI * 2 - dy;
      if (dy < 0.12) continue;
    }
    out.push({ yaw, label: l.name, kind: 'location', dist: d });
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, 3);
}

/**
 * Deckkraft der Spielfigur nach Kameraabstand: ausgeblendet ≤ 0,7 m, dazwischen 0,42 … 1. Voll sichtbar ab 1,35 m
 * (kleinster frei wählbarer Abstand) – zieht eine Wand die Kamera heran (`constrained`), schon bis 1,9 m durchscheinend.
 */
export function nearFade(dist: number, constrained = false): number {
  const full = constrained ? 1.9 : 1.35;
  if (dist >= full) return 1;
  if (dist <= 0.7) return 0;
  return 0.42 + 0.58 * ((dist - 0.7) / (full - 0.7));
}
