/** Kreaturen-Laufzeit (docs/SPEC_WELT.md §4): Verhaltensautomat (rein) und System mit Modellen, Effekten und Lauten */
export {
  CreatureSim,
  HUNTING_MODES,
  SIM,
  CREATURE_RADIUS,
  type CreatureEffect,
  type CreatureEffectKind,
  type CreatureMarker,
  type CreatureMode,
  type CreaturePose,
  type EffectOutcome,
  type SimCreature,
  type SimEnv,
  type SimEvent,
  type SimGroup,
  type SimPlayer,
  type SimPoint,
} from './sim';
export { CreatureSystem, heldLightOf, type CreatureBuffs, type CreatureDebugInfo, type CreatureHost } from './system';
export { createSimEnv, type CreatureAreaLike, type SimEnvOptions } from './env';
export { burnsWebs, isNight, noticeContextFor, noticeRadius, touchDamageFor, type NoticeInputs } from './rules';
