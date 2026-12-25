/**
 * Prozedurales Charaktersystem (Rassen, Kleidung, Ausrüstung, Animation).
 * Öffentliche API siehe docs/SPEC_INTERN.md, Abschnitt 1, und docs/SPEC_WELT.md (Kampfanimationen).
 */
export { CharacterModel, type CharacterAction, type CharacterDetailTier, type CharacterModelOptions, type CharacterTierStats } from './CharacterModel';
export type { AnimStatus } from './combatAnim';
export { computeBody } from './proportions';
export { BONE_NAMES } from './rig';
export { EXPRESSIONS, FACE_SHAPES, type Expression } from './face';
export { GESTURES, type GestureKind } from './gestures';
export { MOODS, MOOD_STYLE, inferMood, moodForDialog, moodForNode, type Mood } from './mood';
