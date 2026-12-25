/**
 * Animations-LOD (Rolle P): Wie oft das Modell einer Figur aktualisiert wird – je nach Entfernung zur
 * Spielfigur und ob sie im Bild ist. Ausgelassene Bilder werden über die angesammelte Zeit nachgeholt
 * (Bewegung bleibt gleich schnell). Genutzt von NpcManager; empfohlen auch für Kreaturen.
 *
 * @returns Intervall in Bildern (1 = jedes Bild)
 */
export function animInterval(dist: number, inView: boolean, talking: boolean): number {
  if (talking || dist < 10) return 1;
  if (!inView) return dist < 25 ? 4 : 8;
  if (dist < 22) return 2;
  if (dist < 45) return 3;
  return 4;
}

/** Soll eine Figur mit Platz `slot` in Bild `frame` aktualisiert werden? (verteilt die Last über die Bilder) */
export function animDue(frame: number, slot: number, interval: number): boolean {
  return (frame + slot) % interval === 0;
}
