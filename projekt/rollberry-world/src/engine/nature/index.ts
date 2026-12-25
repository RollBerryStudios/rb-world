/**
 * Natur & Atmosphäre (Abschnitt 3 der internen Spezifikation).
 *
 * Verdrahtung (Kurzfassung):
 *   const sky = new SkySystem(scene, renderer);           // legt Sonne, Hemi-Licht, Kuppel, Nebel an
 *   const nature = buildNature(region, hf, settlement.colliders, 'high');
 *   scene.add(nature.root);                               // nature.colliders → CollisionWorld
 *   const smoke = new SmokeSystem(settlement.smoke); scene.add(smoke.object);
 *   // pro Frame:
 *   sky.update(minuteOfDay, dt, player.position, camera); // schreibt natureUniforms (Wasser/Rauch lesen mit)
 *   nature.update(dt, { time, minuteOfDay, nightFactor: sky.nightFactor, wind, camera, playerPos });
 *   smoke.update(dt, wind);
 */
export type { Quality } from './uniforms';
export { natureUniforms, nightFactorAt } from './uniforms';
export { buildNature, buildNatureSteps, type NatureArea } from './build';
export { SkySystem } from './sky';
export { SmokeSystem } from './smoke';
