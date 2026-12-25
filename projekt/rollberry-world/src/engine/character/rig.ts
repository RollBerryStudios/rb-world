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
  CLOAK1: 25,
  CLOAK2: 26,
  PROP_R: 27,
  PROP_L: 28,
  LANTERN: 29,
  LINE: 30,
  // Gesicht (Mimik, Blick) – Kinder des Kopfes
  BROW_L: 31,
  BROW_R: 32,
  MOUTH_L: 33,
  MOUTH_R: 34,
  EYE_L: 35,
  EYE_R: 36,
  // Finger (Handposen): Grundgelenke der vier Finger, Mittel-/Endglieder, Daumen – je Hand
  L_FING: 37,
  L_FING2: 38,
  L_THUMB: 39,
  R_FING: 40,
  R_FING2: 41,
  R_THUMB: 42,
} as const;

export const BONE_COUNT = 43;

export const BONE_NAMES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lids',
  'shoulder.L', 'upperArm.L', 'forearm.L', 'hand.L', 'shoulder.R', 'upperArm.R', 'forearm.R', 'hand.R',
  'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R',
  'tail1', 'tail2', 'tail3', 'cloak1', 'cloak2', 'prop.R', 'prop.L', 'lantern', 'line',
  'brow.L', 'brow.R', 'mouth.L', 'mouth.R', 'eye.L', 'eye.R',
  'fingers.L', 'fingers2.L', 'thumb.L', 'fingers.R', 'fingers2.R', 'thumb.R',
];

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
  B.CHEST, B.CLOAK1,
  B.R_HAND, B.L_HAND, B.PROP_L, B.PROP_R,
  B.HEAD, B.HEAD, B.HEAD, B.HEAD, B.HEAD, B.HEAD,
  B.L_HAND, B.L_FING, B.L_HAND,
  B.R_HAND, B.R_FING, B.R_HAND,
];
