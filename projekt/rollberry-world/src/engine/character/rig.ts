/** Knochen-Indizes des prozeduralen Figurenskeletts */
export const B = {
  ROOT: 0,
  HIPS: 1,
  SPINE: 2,
  CHEST: 3,
  NECK: 4,
  HEAD: 5,
  JAW: 6,
  LIDS: 7,
  L_SHO: 8,
  L_UARM: 9,
  L_FARM: 10,
  L_HAND: 11,
  R_SHO: 12,
  R_UARM: 13,
  R_FARM: 14,
  R_HAND: 15,
  L_THIGH: 16,
  L_SHIN: 17,
  L_FOOT: 18,
  R_THIGH: 19,
  R_SHIN: 20,
  R_FOOT: 21,
  TAIL1: 22,
  TAIL2: 23,
  TAIL3: 24,
  PROP_R: 25,
  PROP_L: 26,
  LANTERN: 27,
  LINE: 28,
  // Gesicht (Mimik, Blick) – Kinder des Kopfes
  BROW_L: 29,
  BROW_R: 30,
  MOUTH_L: 31,
  MOUTH_R: 32,
  EYE_L: 33,
  EYE_R: 34,
  // Finger (Handposen): je Hand Zeige-, Mittel-, Ring-, Kleinfinger mit drei Gliedern, Daumen mit zwei – fingerBone()
  L_FING: 35,
  L_FING2: 36,
  L_FING3: 37,
  L_THUMB: 47,
  L_THUMB2: 48,
  R_FING: 49,
  R_FING2: 50,
  R_FING3: 51,
  R_THUMB: 61,
  R_THUMB2: 62,
} as const;

/** Knochen, die in Posen (animator.ts) stehen; die Finger folgen dahinter und werden aus Handposen berechnet */
export const POSE_BONES = 35;
/** Fingerknochen je Hand: 4 × 3 Glieder + 2 Daumenglieder */
export const HAND_BONES = 14;
/** Festes Skelett; dahinter hängen je Figur die Knochen für Haar und Umhang (swing.ts) */
export const BONE_COUNT = POSE_BONES + 2 * HAND_BONES;

/** Fingerknochen: side 1 = links, −1 = rechts; finger 0 Zeige- … 3 Kleinfinger, 4 Daumen; joint 0 Grundglied … */
export function fingerBone(side: number, finger: number, joint: number): number {
  return (side > 0 ? B.L_FING : B.R_FING) + finger * 3 + joint;
}

const HAND_NAMES = ['index', 'middle', 'ring', 'little'].flatMap((n) => [1, 2, 3].map((k) => n + k)).concat('thumb1', 'thumb2');

export const BONE_NAMES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lids',
  'shoulder.L', 'upperArm.L', 'forearm.L', 'hand.L', 'shoulder.R', 'upperArm.R', 'forearm.R', 'hand.R',
  'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R',
  'tail1', 'tail2', 'tail3', 'prop.R', 'prop.L', 'lantern', 'line',
  'brow.L', 'brow.R', 'mouth.L', 'mouth.R', 'eye.L', 'eye.R',
  ...HAND_NAMES.map((n) => n + '.L'), ...HAND_NAMES.map((n) => n + '.R'),
];

const handParents = (hand: number, first: number): number[] =>
  Array.from({ length: HAND_BONES }, (_, i) => ((i < 12 ? i % 3 : i - 12) === 0 ? hand : first + i - 1));

export const PARENT: number[] = [
  -1, // root
  B.ROOT, // hips
  B.HIPS, // spine
  B.SPINE, // chest
  B.CHEST, // neck
  B.NECK, // head
  B.HEAD, // jaw
  B.HEAD, // lids
  B.CHEST, B.L_SHO, B.L_UARM, B.L_FARM,
  B.CHEST, B.R_SHO, B.R_UARM, B.R_FARM,
  B.HIPS, B.L_THIGH, B.L_SHIN,
  B.HIPS, B.R_THIGH, B.R_SHIN,
  B.HIPS, B.TAIL1, B.TAIL2,
  B.R_HAND, B.L_HAND, B.PROP_L, B.PROP_R,
  B.HEAD, B.HEAD, B.HEAD, B.HEAD, B.HEAD, B.HEAD,
  ...handParents(B.L_HAND, B.L_FING), ...handParents(B.R_HAND, B.R_FING),
];
