import type {
  BuildingDef,
  ChestDef,
  LocationDef,
  NavNodeDef,
  PickupDef,
  PropDef,
  ReadableDef,
  SpecialDef,
  TerrainLayout,
  Vec2,
} from '../../types';
import { yawOf } from '../geometry';
import { GOBLIN_CAMP, NIGHT_WOLVES, WOLF_DEN } from './encounters';
import { fishingSpecials } from '../../fishing';

/**
 * Außenbereich „Tal von Eichenfurt“.
 * Koordinaten: x = Osten, z = Süden (−z = Norden). Einheit: Meter.
 * Marktplatz bei (0,0). Fluss „Silberlauf“ östlich des Dorfes, Brücke bei z≈6.
 */
export const EXTERIOR = 'eichenfurt.exterior';
const A = EXTERIOR;

// ───────────────────────────── D&D-Orte: Stollenmundloch ─────────────────────────────

/** Mitte des Gittertors am Stollenmundloch und Blickrichtung des Eingangs (lokal +Z zeigt hinaus zum Pfad) */
export const MINE_GATE: Vec2 = [-44.5, -95];
/** Wetterschacht des Silberstollens am Nordhang über dem Mundloch (q_shaft, Version 2.22) */
export const AIR_SHAFT: Vec2 = [-58, -113];
export const MINE_GATE_ROT = 0.6;
const mf = (fwd: number, right: number): Vec2 => [
  MINE_GATE[0] + Math.sin(MINE_GATE_ROT) * fwd + Math.cos(MINE_GATE_ROT) * right,
  MINE_GATE[1] + Math.cos(MINE_GATE_ROT) * fwd - Math.sin(MINE_GATE_ROT) * right,
];
/** Punkt vor dem Stollenmundloch (fwd Meter hinaus, right Meter nach rechts) */
export const mineFront = mf;
const MINE_APRON: Vec2 = mf(2.6, 0.4);

export const TERRAIN: TerrainLayout = {
  size: 480,
  resolution: 241,
  playExtent: 165,
  baseHeight: 1.0,
  waterLevel: -0.35,
  river: {
    points: [
      [64, -250], [60, -190], [58, -150], [48, -105], [40, -70], [38, -40], [42, -10], [46, 8], [44, 30],
      [36, 60], [29, 95], [30, 130], [38, 170], [44, 250],
    ],
    width: 10,
    depth: 1.6,
  },
  roads: [
    { id: 'main_w', points: [[-175, 1], [-130, -2], [-95, 0], [-60, 0], [-35, 0], [-12, 0]], width: 4.6, kind: 'road' },
    { id: 'main_e', points: [[12, 0], [24, 3], [33, 5.6], [36, 6]], width: 4.6, kind: 'road' },
    { id: 'east', points: [[56, 6], [66, 5], [78, 1], [86, -3]], width: 4.2, kind: 'road' },
    { id: 'se_road', points: [[86, -3], [104, 14], [130, 31], [175, 47]], width: 3.8, kind: 'road' },
    // Weiler Lindenbruch an der Weststraße (Version 2.18)
    { id: 'hamlet_lane', points: [[-104, 0], [-106, 10], [-108, 20]], width: 2.4, kind: 'path' },
    // Lager der Gefährten am Ostufer des Silberlaufs (Version 2.19)
    { id: 'camp_trail', points: [[66, 5], [66.5, 18], [65.5, 30], [64.3, 37.5]], width: 1.8, kind: 'trail' },
    // Köhlerei am Südforst (Version 2.10)
    { id: 'koehler_path', points: [[104, 14], [108, 28], [110, 42], [111, 55]], width: 2.2, kind: 'path' },
    // Steinkreis im Südforst und Altes Zollhaus (Version 2.11)
    { id: 'circle_trail', points: [[117, 70], [122, 84], [130, 96], [136, 104]], width: 1.8, kind: 'trail' },
    { id: 'toll_yard', points: [[139, 35], [141, 33.5]], width: 2.4, kind: 'path' },
    { id: 'forest_road', points: [[86, -3], [92, -22], [97, -46], [101, -61]], width: 3.2, kind: 'path' },
    { id: 'ruin_path', points: [[108, -88], [113, -102], [119, -116], [125, -126], [128, -129]], width: 2.6, kind: 'trail' },
    { id: 'temple_lane', points: [[3, -12], [4, -28], [4, -40]], width: 3.2, kind: 'road' },
    { id: 'nw_lane', points: [[-19, 0], [-20, -14], [-21, -30], [-23, -40]], width: 2.6, kind: 'path' },
    { id: 'mill_lane', points: [[25, 3], [26, -12], [25, -28], [22, -37], [21, -40]], width: 2.6, kind: 'path' },
    { id: 'farm_road', points: [[-7, 11], [-15, 27], [-26, 40], [-46, 57], [-70, 75], [-88, 88], [-100, 96]], width: 3.6, kind: 'road' },
    { id: 'fisher_lane', points: [[7, 11], [10, 30], [13, 50], [14, 66], [17, 77]], width: 2.4, kind: 'path' },
    { id: 'herbal_path', points: [[-28, 1], [-28, 10]], width: 2, kind: 'path' },
    { id: 'house3_path', points: [[-20, 32], [-30, 32]], width: 1.8, kind: 'path' },
    { id: 'house5_path', points: [[-35, -3], [-40, -28], [-42, -33]], width: 1.8, kind: 'path' },
    { id: 'clearing_cross', points: [[101, -61], [104, -72], [108, -88]], width: 2.4, kind: 'trail' },
    { id: 'farm_yard', points: [[-100, 96], [-104, 98], [-100, 108]], width: 3, kind: 'path' },
    // D&D-Erweiterung: Pfade zu Wolfsbau, Goblinlager und Silberstollen
    { id: 'wolf_path', points: [[-128, -2], [-131, -10], [-136, -18], [-138.6, -25], [-140, -29.5]], width: 1.8, kind: 'trail' },
    { id: 'camp_path', points: [[97, -46], [108, -49], [118, -52], [128, -55], [138, -58], [142.5, -59.5]], width: 1.8, kind: 'trail' },
    { id: 'mine_path', points: [[-23, -40], [-28, -41], [-31.5, -44], [-33, -52], [-34, -62], [-36, -72], [-39, -82], [-42.2, -89], [-43.4, -92.6]], width: 2.4, kind: 'path' },
  ],
  plazas: [{ pos: [0, 0], radius: 13 }],
  flats: [
    { pos: [0, -5], radius: 68, falloff: 30 },
    { pos: [-105, 100], radius: 34, falloff: 22 },
    { pos: [18, 75], radius: 14, falloff: 10 },
    { pos: [-30, 60], radius: 26, falloff: 14 },
    { pos: [114, 62], radius: 15, falloff: 10 },
    { pos: [-109, 30], radius: 19, falloff: 10 },
    { pos: [64, 45], radius: 14, falloff: 9 },
    { pos: [141, 30], radius: 11, falloff: 8 },
    // Vorplatz des Silberstollens und Goblinlager
    { pos: MINE_APRON, radius: 3.6, height: 3.6, falloff: 6 },
    { pos: GOBLIN_CAMP, radius: 9, height: -0.25, falloff: 8 },
  ],
  hills: [
    { pos: [128, -140], radius: 36, height: 7.5, flatTop: 15 },
    { pos: [-130, -40], radius: 45, height: 9 },
    { pos: [140, 110], radius: 50, height: 8 },
    { pos: [-60, -110], radius: 40, height: 6 },
    { pos: [70, -60], radius: 18, height: 2.5 },
    // steiler Hang über dem Stollenmundloch
    { pos: [-49.5, -102.5], radius: 12, height: 5 },
  ],
  forests: [
    {
      id: 'daemmerwald',
      polygon: [[66, -26], [82, -16], [100, -14], [130, -10], [175, -18], [175, -180], [66, -180], [60, -125], [62, -80], [60, -50]],
      density: 1,
      kinds: ['oak', 'fir', 'birch', 'oak', 'fir'],
    },
    {
      id: 'nordwald',
      polygon: [[-180, -180], [55, -180], [48, -112], [10, -98], [-40, -92], [-90, -100], [-180, -86]],
      density: 0.75,
      kinds: ['fir', 'fir', 'oak', 'birch'],
    },
    {
      id: 'westhain',
      polygon: [[-180, -86], [-145, -78], [-140, -20], [-150, 40], [-180, 60]],
      density: 0.6,
      kinds: ['oak', 'birch'],
    },
    {
      id: 'suedforst',
      polygon: [[64, 92], [175, 70], [175, 180], [50, 180], [52, 130]],
      density: 0.6,
      kinds: ['oak', 'birch', 'fir'],
    },
    {
      id: 'suedwesthain',
      polygon: [[-180, 150], [-60, 160], [-40, 180], [-180, 180]],
      density: 0.6,
      kinds: ['oak', 'fir'],
    },
  ],
  clearings: [
    { pos: [105, -75], radius: 17 },
    { pos: [140, 108], radius: 11 },
    { pos: [128, -140], radius: 22 },
    { pos: WOLF_DEN, radius: 10 },
    { pos: GOBLIN_CAMP, radius: 14 },
    { pos: [-42.5, -92.5], radius: 10 },
    // Wetterschacht am Nordhang (q_shaft)
    { pos: AIR_SHAFT, radius: 4.5 },
    { pos: NIGHT_WOLVES, radius: 8 },
  ],
  fields: [
    { id: 'wheat_v1', polygon: [[-22, 50], [-36, 61], [-24, 74], [-8, 61]], crop: 'wheat' },
    { id: 'veg_mahlstein', polygon: [[-6, 38], [5, 36], [7, 47], [-4, 49]], crop: 'vegetables' },
    { id: 'wheat_v2', polygon: [[-52, 73], [-70, 86], [-57, 99], [-39, 85]], crop: 'wheat' },
    { id: 'cabbage_v', polygon: [[-12, 80], [4, 76], [6, 90], [-10, 93]], crop: 'cabbage' },
    { id: 'farm_wheat', polygon: [[-142, 64], [-120, 60], [-117, 84], [-140, 88]], crop: 'wheat' },
    { id: 'farm_soil', polygon: [[-140, 92], [-124, 90], [-123, 104], [-139, 106]], crop: 'soil' },
    { id: 'hamlet_pasture', polygon: [[-116.5, 39.5], [-93.5, 39.5], [-92.5, 55], [-117, 55]], crop: 'pasture' },
    { id: 'farm_pasture', polygon: [[-92, 124], [-68, 116], [-62, 146], [-90, 150]], crop: 'pasture' },
    { id: 'herb_garden', polygon: [[-21, 9], [-15, 9], [-15, 17], [-21, 17]], crop: 'herbs' },
  ],
  meadowTrees: 70,
  decks: [
    { id: 'bridge_silberlauf', a: [35, 6], b: [57, 6], width: 4.4, hump: 1.1, lift: 0.15, kind: 'stone_bridge' },
    { id: 'fisher_pier', a: [19.5, 77], b: [30, 77], width: 2.2, hump: 0, lift: 0.18, kind: 'wood_pier', flat: true },
  ],
};

// ───────────────────────────── Gebäude ─────────────────────────────

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'tavern', name: 'Taverne „Zum Goldenen Krug“', style: 'timber', pos: [-9, -22], rot: 0, size: [14, 10], floors: 2,
    roof: 'gable', roofColor: 'red', wallColor: '#efe4cc',
    door: { offset: 0, interior: 'tavern' }, chimneys: [[-5, -2], [5, 2]],
    annexes: [{ pos: [0, -6.5], size: [7, 3], height: 3, roof: 'lean' }],
    sign: { icon: 'mug', text: 'Zum Goldenen Krug' }, lightVariant: 2, extras: ['balcony', 'flower_boxes', 'porch'],
  },
  {
    id: 'store', name: 'Kesselflicks Gemischtwaren', style: 'timber', pos: [18, -15], rot: yawOf([18, -15], [6, -4]), size: [9, 8], floors: 2,
    roof: 'gable', roofColor: 'brown', wallColor: '#e8d8b0',
    door: { offset: 0, interior: 'store' }, chimneys: [[3, -2]], sign: { icon: 'sack', text: 'Gemischtwaren' }, lightVariant: 1, extras: ['flower_boxes'],
  },
  {
    id: 'smithy', name: 'Ambossbarts Schmiede', style: 'stone', pos: [19, 16], rot: Math.PI, size: [10, 8], floors: 1,
    roof: 'gable', roofColor: 'slate', wallColor: '#9a948a',
    door: { offset: -1.5, interior: 'smithy' }, chimneys: [[2.5, -1.5]],
    annexes: [{ pos: [7, 0], size: [4, 6], height: 2.8, roof: 'lean' }],
    sign: { icon: 'anvil', text: 'Schmiede' }, lightVariant: 0, extras: ['forge_annex'],
  },
  {
    id: 'herbalist', name: 'Tauglanz’ Kräuterstube', style: 'timber', pos: [-28, 14], rot: Math.PI, size: [8, 7], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#e4dcc0',
    door: { offset: 0, interior: 'herbalist' }, chimneys: [[2, 1.2]], sign: { icon: 'mortar', text: 'Kräuterstube' }, lightVariant: 1, extras: ['flower_boxes'],
  },
  {
    id: 'temple', name: 'Tempel des Morgenlichts', style: 'temple', pos: [4, -50], rot: 0, size: [11, 17], floors: 2,
    roof: 'gable', roofColor: 'slate', wallColor: '#cfc8b8',
    door: { offset: 0, interior: 'temple' }, lightVariant: 2, extras: ['bell_tower', 'steps'],
  },
  {
    id: 'townhall', name: 'Rathaus von Eichenfurt', style: 'timber_stone', pos: [-31, -21], rot: yawOf([-31, -21], [-12, -4]), size: [12, 10], floors: 2,
    roof: 'hip', roofColor: 'slate', wallColor: '#f0e8d4',
    door: { offset: 0, interior: 'townhall' }, chimneys: [[-4, -2]], sign: { icon: 'scroll', text: 'Rathaus' }, lightVariant: 0, extras: ['tower', 'steps'],
  },
  {
    id: 'stable', name: 'Stall', style: 'stable', pos: [-50, 15], rot: Math.PI, size: [12, 7], floors: 1,
    roof: 'gable', roofColor: 'brown', wallColor: '#8a6a4a',
    door: { offset: 0, lockedText: 'Der Stall. Es riecht nach Heu und Pferd – Pip kümmert sich hier um die Tiere.' },
    sign: { icon: 'horseshoe', text: 'Stall' }, lightVariant: 0, extras: ['open_front'],
  },
  {
    id: 'granary', name: 'Kornspeicher', style: 'granary', pos: [-47, -13], rot: 0, size: [7, 6], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#9a7a52',
    door: { offset: 0, lockedText: 'Der Kornspeicher ist mit einem schweren Riegel verschlossen.' }, lightVariant: 0, extras: ['stilts'],
  },
  {
    id: 'mill', name: 'Wassermühle', style: 'mill', pos: [29, -40], rot: -Math.PI / 2, size: [9, 8], floors: 2,
    roof: 'gable', roofColor: 'red', wallColor: '#e8dcc0',
    door: { offset: 0, lockedText: 'Die Mühle. Das Rumpeln des Mahlwerks dröhnt durch die Tür – Wendel lässt niemanden ans Mahlwerk.' },
    chimneys: [[-2.5, 1]], sign: { icon: 'wheat', text: 'Mühle' }, lightVariant: 0, extras: ['water_wheel'],
  },
  {
    id: 'house_mahlstein', name: 'Haus der Familie Mahlstein', style: 'timber', pos: [-2, 27], rot: Math.PI, size: [9, 7], floors: 2,
    roof: 'gable', roofColor: 'red', wallColor: '#f2e6c8',
    door: { offset: 0.8, interior: 'house_mahlstein' }, chimneys: [[3, 0.5]], lightVariant: 1, extras: ['flower_boxes'],
  },
  {
    id: 'house_rosa', name: 'Rosas Häuschen', style: 'timber', pos: [22, 33], rot: -Math.PI / 2, size: [8, 7], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#f0dcc0',
    door: { offset: 0, lockedText: 'Rosas Häuschen. Durchs Fenster sieht man blitzblanke Kupfertöpfe. Die Tür ist verschlossen.' },
    chimneys: [[2, 1]], lightVariant: 2, extras: ['flower_boxes'],
  },
  {
    id: 'house_weber', name: 'Haus der Familie Weber', style: 'timber', pos: [-34, 32], rot: Math.PI / 2, size: [8, 7], floors: 2,
    roof: 'gable', roofColor: 'brown', wallColor: '#e8e0d0',
    door: { offset: 0, lockedText: 'Das Haus der Weberfamilie. Drinnen klappert ein Webstuhl. Die Tür ist verriegelt.' },
    chimneys: [[-2, -1]], lightVariant: 0,
  },
  {
    id: 'house_thorgrim', name: 'Thorgrims Steinhaus', style: 'stone', pos: [33, 21], rot: Math.PI, size: [8, 7], floors: 1,
    roof: 'gable', roofColor: 'slate', wallColor: '#8a8478',
    door: { offset: 0, lockedText: 'Thorgrims Haus. Ein eisernes Schloss, das zweifellos er selbst geschmiedet hat.' },
    chimneys: [[2.5, 1]], lightVariant: 1,
  },
  {
    id: 'house_gerlinde', name: 'Haus der Witwe Gerlinde', style: 'timber_stone', pos: [-46, -36], rot: yawOf([-46, -36], [-36, -26]), size: [8, 7], floors: 2,
    roof: 'gable', roofColor: 'moss', wallColor: '#ece0c8',
    door: { offset: 0, lockedText: 'Hier wohnt die alte Witwe Gerlinde. Sie öffnet Fremden nicht.' },
    chimneys: [[2, -1]], lightVariant: 2, extras: ['flower_boxes'],
  },
  {
    id: 'house_baecker', name: 'Backhaus', style: 'timber_stone', pos: [-24, -48], rot: yawOf([-24, -48], [-21, -32]), size: [9, 7], floors: 1,
    roof: 'gable', roofColor: 'red', wallColor: '#f0e4c8',
    door: { offset: 0, lockedText: 'Das Gemeinschaftsbackhaus. Der Ofen ist kalt – gebacken wird nur an Markttagen.' },
    chimneys: [[2.5, -1], [-2.5, -1]], lightVariant: 0,
  },
  {
    id: 'watchtower', name: 'Brückenwachturm', style: 'tower', pos: [33, -4], rot: 0, size: [4.5, 4.5], floors: 3,
    roof: 'cone', roofColor: 'slate', wallColor: '#9a948a',
    door: { offset: 0, lockedText: 'Der Wachturm. Rhogar hält von hier aus Wache über die Brücke.' }, lightVariant: 1,
  },
  {
    // Weiler Lindenbruch: Weberei und Schäferhütte an der Weststraße
    id: 'weaver_house', name: 'Weberei Garnweber', style: 'timber', pos: [-117, 27], rot: Math.PI / 2, size: [9, 7], floors: 2,
    roof: 'gable', roofColor: 'red', wallColor: '#efe4cc',
    door: { offset: 0, interior: 'weaver_house' }, chimneys: [[2, 1]], lightVariant: 1, extras: ['flower_boxes'],
  },
  {
    id: 'shepherd_hut', name: 'Schäferhütte', style: 'hut', pos: [-100, 33], rot: -Math.PI / 2, size: [6, 5], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#8a7252',
    door: { offset: 0, interior: 'shepherd_hut' }, chimneys: [[-1.5, -1]], lightVariant: 2,
  },
  {
    // Altes Zollhaus an der Hohensteiner Straße: seit der Pass gesperrt ist, kommt kaum noch jemand vorbei
    id: 'tollhouse', name: 'Altes Zollhaus', style: 'timber', pos: [141, 28], rot: 0, size: [8, 6], floors: 2,
    roof: 'gable', roofColor: 'red', wallColor: '#e9dfc8',
    door: { offset: 0, interior: 'tollhouse' }, chimneys: [[2.5, -1]], lightVariant: 1, extras: ['flower_boxes'],
  },
  {
    // Köhlerhütte am Rand des Südforsts: Ruprecht Schwarzhand brennt hier die Holzkohle für Thorgrims Esse
    id: 'koehler_hut', name: 'Köhlerhütte', style: 'hut', pos: [111, 63], rot: Math.PI, size: [7, 6], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#7a6248',
    door: { offset: 0, interior: 'koehler_hut' }, chimneys: [[2, 1]], lightVariant: 2,
  },
  {
    id: 'fisher_hut', name: 'Jaspers Fischerhütte', style: 'hut', pos: [14, 77], rot: Math.PI / 2, size: [6, 5], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#8a6a4a',
    door: { offset: 0, lockedText: 'Jaspers Hütte. Netze trocknen am Zaun. Die Tür ist mit einem Strick zugebunden.' },
    chimneys: [[-1.5, -1]], sign: { icon: 'fish', text: 'Fisch' }, lightVariant: 2,
  },
  {
    id: 'farmhouse', name: 'Bauernhaus Grünwiese', style: 'timber', pos: [-110, 96], rot: Math.PI / 2, size: [12, 8], floors: 1,
    roof: 'thatch', roofColor: 'thatch', wallColor: '#efe2c4',
    door: { offset: 0, lockedText: 'Idas Bauernhaus. Durch die Tür dringt der Duft von Honig.' },
    chimneys: [[-3, -1.5]], lightVariant: 0, extras: ['flower_boxes', 'dovecote'],
  },
  {
    id: 'barn', name: 'Scheune Grünwiese', style: 'barn', pos: [-99, 116], rot: Math.PI, size: [14, 9], floors: 1,
    roof: 'gable', roofColor: 'brown', wallColor: '#7a5a3a',
    door: { offset: 0, lockedText: 'Die Scheune ist voller Heu. Ein Hahn beäugt dich misstrauisch.' }, lightVariant: 0,
  },
];

// ───────────────────────────── Ruine „Alte Warte“ (Ruinen-Bauteile als Props) ─────────────────────────────

const RUIN: Vec2 = [128, -140];
const rp = (dx: number, dz: number): Vec2 => [RUIN[0] + dx, RUIN[1] + dz];

const RUIN_PROPS: PropDef[] = [
  // Ringmauer (Quadrat 26 × 26) mit Lücken; Tor im Süden bei dx −2
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(-13, 12), rp(-4, 12)], scale: 3.2 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(1, 12), rp(13, 12)], scale: 2.4 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(13, 12), rp(13, 2)], scale: 3.6 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(13, -3), rp(13, -13)], scale: 4.2 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(13, -13), rp(2, -13)], scale: 4.8 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(-3, -13), rp(-13, -13)], scale: 3.0 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(-13, -13), rp(-13, -2)], scale: 2.6 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(-13, 3), rp(-13, 12)], scale: 2.0 },
  // Innenmauer: Nische im Nordosten (Truhe hinter Dornenranken)
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(6, -13), rp(6, -6)], scale: 2.6 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(6, -6), rp(8.2, -6)], scale: 2.4 },
  { type: 'ruin_wall', pos: rp(0, 0), points: [rp(11, -6), rp(13, -6)], scale: 2.4 },
  // Eingestürzter Turm in der Nordwestecke, Torbogen, Säulen, Schutt
  { id: 'ruin_tower', type: 'ruin_tower', pos: rp(-11, -11), scale: 1 },
  { type: 'ruin_arch', pos: rp(-1.5, 12), rot: 0, scale: 1 },
  { type: 'ruin_pillar', pos: rp(-6, -4), scale: 1, variant: 0 },
  { type: 'ruin_pillar', pos: rp(-6, 4), scale: 1, variant: 1 },
  { type: 'ruin_pillar', pos: rp(4, 5), scale: 1, variant: 2 },
  { type: 'ruin_pillar', pos: rp(-2, -7), scale: 1, variant: 1 },
  { type: 'rubble', pos: rp(-9, 8), scale: 1.4 },
  { type: 'rubble', pos: rp(9, 7), scale: 1.1 },
  { type: 'rubble', pos: rp(-10, -6), scale: 1.6 },
  { type: 'rubble', pos: rp(3, -10), scale: 1 },
  { type: 'rubble', pos: rp(15, 4), scale: 1.2 },
  { type: 'ruin_floor', pos: rp(0, 0), scale: 24 },
  { id: 'ruin.seal', type: 'ruin_seal', pos: rp(0, -1), scale: 1 },
  { type: 'brazier_old', pos: rp(-3, 9), scale: 1 },
  { type: 'brazier_old', pos: rp(3, 9), scale: 1 },
  { type: 'ivy', pos: rp(13, -8), rot: Math.PI / 2, scale: 1 },
  { type: 'ivy', pos: rp(-13, -8), rot: -Math.PI / 2, scale: 1 },
  { type: 'ivy', pos: rp(-8, -13), rot: Math.PI, scale: 1 },
  { type: 'magic_wisps', id: 'ruin.wisps', pos: rp(0, -2), scale: 1 },
];

// ───────────────────────────── D&D-Orte (Wolfsbau, Goblinlager, Silberstollen, Kopfgeldtafel) ─────────────────────────────

const [cx, cz] = GOBLIN_CAMP;
const cp = (dx: number, dz: number): Vec2 => [cx + dx, cz + dz];
const faceCamp = (p: Vec2) => yawOf(p, GOBLIN_CAMP);
const DEN_ROCK: Vec2 = [-145, -40.5];

const ADVENTURE_PROPS: PropDef[] = [
  // Wolfsbau: Felsnase mit Höhle, Knochen, zertretenes Gras, umgestürzter Stamm am Pfad
  { id: 'wolfden.rock', type: 'wolf_den', pos: DEN_ROCK, rot: yawOf(DEN_ROCK, WOLF_DEN) },
  { type: 'trampled_ground', pos: [-140.8, -35.2], scale: 7.5 },
  { type: 'bone_pile', pos: [-142.6, -36.0], rot: 0.4 },
  { type: 'bone_pile', pos: [-137.6, -37.4], rot: 2.1, scale: 0.7 },
  { type: 'bone_pile', pos: [-143.8, -31.2], rot: 4.0, scale: 0.6 },
  { type: 'paw_prints', pos: [0, 0], points: [[-139.6, -29], [-138.4, -24.5], [-137, -20]] },
  { type: 'log_fallen', pos: [-129.6, -12.4], rot: 1.2, scale: 1.1 },
  { type: 'log_fallen', pos: [-142.6, -26.8], rot: -0.4, scale: 0.8 },
  // Goblinlager: drei Zelte, Palisadenreste, Lagerfeuer (Licht + Rauch), Kisten, Waffenständer, Knochen, Totem
  { type: 'trampled_ground', pos: cp(0, 0.5), scale: 11, variant: 1 },
  { type: 'campfire_lit', pos: GOBLIN_CAMP, rot: 0.3 },
  { type: 'goblin_tent', pos: cp(-5.6, -4.6), rot: faceCamp(cp(-5.6, -4.6)), variant: 0 },
  { type: 'goblin_tent', pos: cp(6.2, -5.0), rot: faceCamp(cp(6.2, -5.0)), variant: 1 },
  { type: 'goblin_tent', pos: cp(5.8, 6.2), rot: faceCamp(cp(5.8, 6.2)), variant: 2 },
  { type: 'palisade', pos: [0, 0], points: [cp(-8.5, 7.5), cp(-3.5, 10.6), cp(2, 11.4)] },
  { type: 'palisade', pos: [0, 0], points: [cp(10.6, 4.4), cp(11.6, -1.5), cp(10.4, -6.8)], variant: 1 },
  { type: 'palisade', pos: [0, 0], points: [cp(4.5, -10.4), cp(-1.5, -11.2), cp(-6.5, -9.6)], variant: 2 },
  { type: 'weapon_rack_crude', pos: cp(7.8, 0.6), rot: faceCamp(cp(7.8, 0.6)) },
  { type: 'crate', pos: cp(-4.2, 6.0), rot: 0.5 },
  { type: 'crate', pos: cp(-3.3, 6.7), rot: 0.1, scale: 0.75 },
  { type: 'barrel', pos: cp(-5.1, 5.3), variant: 1 },
  { type: 'bone_pile', pos: cp(-6.6, -0.8), rot: 1.2 },
  { type: 'bone_pile', pos: cp(2.4, -7.4), rot: 2.8, scale: 0.7 },
  { type: 'skull_totem', pos: cp(-9.4, 2.4), rot: yawOf(cp(-9.4, 2.4), [138, -58]) },
  { type: 'sleeping_furs', pos: cp(-2.6, -6.4), rot: 0.4 },
  // Silberstollen: Mundloch mit Holzrahmen und Gittertor, Gleise, Lore, Abraumhalde, Laternenpfosten
  { id: 'mine.entrance', type: 'mine_entrance', pos: MINE_GATE, rot: MINE_GATE_ROT },
  { type: 'trampled_ground', pos: mf(2.4, 0.6), scale: 6, variant: 2 },
  { type: 'mine_rails', pos: [0, 0], points: [mf(0.4, 0), mf(3.8, 0), mf(5.6, 1.8), mf(5.4, 5.2), mf(4.6, 7.0)] },
  { type: 'mine_cart_out', pos: mf(5.7, 3.2), rot: MINE_GATE_ROT + Math.PI / 2 + 0.25 },
  { type: 'spoil_heap', pos: mf(4.6, 8.8), rot: 0.4 },
  { id: 'lantern.mine', type: 'lamp_post', pos: mf(1.6, -2.4), rot: MINE_GATE_ROT + Math.PI },
  { type: 'wood_pile', pos: mf(1.2, -4.4), rot: MINE_GATE_ROT + 0.2 },
  // Kopfgeldtafel am Brückenwachturm
  { id: 'bounty.board', type: 'notice_board', pos: [28.2, -0.8], rot: 0 },
];

// ───────────────────────────── Sonstige Objekte ─────────────────────────────

const lanterns: Vec2[] = [
  [-13, -9], [11, -10], [-11, 10], [12, 9], [-30, 2.8], [-55, 2.8], [-75, -2.8], [22, 6], [31, 8.2], [58, 8.8],
  [1.2, -26], [6.6, -37], [-17.6, -16], [9, 28], [-16.5, 21], [24.5, -24], [-98, 92], [17.5, 74], [-40, 52],
];

// ───────────────────────────── Lager der Gefährten (Version 2.19) ─────────────────────────────

/** Feuerstelle des Lagers am Ostufer des Silberlaufs */
const CAMP: Vec2 = [64, 45];
/** Punkt auf einem Kreis um das Feuer (Winkel 0 = Süden, wie die Blickrichtung) */
const campAt = (angle: number, r: number): Vec2 => [CAMP[0] + Math.sin(angle) * r, CAMP[1] + Math.cos(angle) * r];
const towardCamp = (p: Vec2): number => Math.atan2(CAMP[0] - p[0], CAMP[1] - p[1]);
/** Winkel der sieben Schlafrollen: sechs zwischen Feuer und Zelten, die siebte (Pelaios) abseits im Nordosten */
const CAMP_BEDS: [number, number][] = [[0.55, 4.9], [5.75, 4.9], [1.05, 4.9], [5.25, 4.9], [2.0, 4.9], [4.3, 4.9], [2.62, 6.6]];
const CAMP_TENTS = [0, 1.5, 4.75];
const CAMP_PROPS: PropDef[] = [
  { type: 'campfire_lit', pos: CAMP, rot: 0.4 },
  // der Ast, den Allanon am ersten Morgen von der Weststraße räumt
  { type: 'log_fallen', pos: [-70.5, 4.7], rot: Math.PI / 2 },
  ...CAMP_TENTS.map((a, i): PropDef => ({ type: 'camp_tent', id: `camp.tent${i + 1}`, pos: campAt(a, 8.6), rot: towardCamp(campAt(a, 8.6)), variant: i })),
  ...CAMP_BEDS.map(([a, r], i): PropDef => ({ type: 'bedroll', pos: campAt(a, r), rot: towardCamp(campAt(a, r)), variant: i })),
  // sieben Sitzklötze rund ums Feuer – an den Plätzen camp.f1 … camp.f7
  ...Array.from({ length: 7 }, (_, i): PropDef => ({ id: `camp.seat${i + 1}`, type: 'log_seat', pos: campAt((i / 7) * Math.PI * 2, 3.0), rot: i * 0.9 })),
  { type: 'crate', pos: [66.9, 52.3], rot: 0.3 },
  { type: 'crate', pos: [58.6, 52.6], rot: -0.4 },
  { type: 'barrel', pos: [59.7, 53.4] },
  { type: 'wood_pile', pos: [70.6, 50.6], rot: 0.9 },
  { type: 'laundry_line', pos: [57.4, 40.2], rot: 0.5 },
];

export const PROPS: PropDef[] = [
  ...CAMP_PROPS,
  { id: 'market.fountain', type: 'fountain', pos: [0, 0], scale: 1 },
  { type: 'market_stall', pos: [-8.5, 5], rot: yawOf([-8.5, 5], [0, 0]), variant: 0, color: '#b03a2a' },
  { type: 'market_stall', pos: [8.5, 6], rot: yawOf([8.5, 6], [0, 0]), variant: 1, color: '#2a5a8a' },
  { type: 'market_stall', pos: [9, -5.5], rot: yawOf([9, -5.5], [0, 0]), variant: 2, color: '#d8b04a' },
  { id: 'market.board', type: 'notice_board', pos: [-11, -5.2], rot: yawOf([-11, -5.2], [0, 0]) },
  ...lanterns.map((p, i): PropDef => ({ id: `lantern.${i}`, type: 'lamp_post', pos: p })),
  { type: 'bench', pos: [-14.5, -14.2], rot: 0 },
  { type: 'bench', pos: [-3.5, -14.6], rot: 0 },
  { type: 'bench', pos: [6, 11.5], rot: Math.PI },
  { type: 'barrel', pos: [-1.2, -16.4], variant: 0 },
  { type: 'barrel', pos: [-0.4, -15.6], variant: 1 },
  { type: 'barrel_stack', pos: [-17.4, -19], rot: Math.PI / 2 },
  { type: 'crate', pos: [12.4, -9.6], rot: 0.4 },
  { type: 'crate', pos: [13.1, -8.7], rot: 0.1, scale: 0.8 },
  { type: 'cart', pos: [-12, 4], rot: 1.2 },
  { type: 'wood_pile', pos: [26, 14], rot: Math.PI / 2 },
  { type: 'wood_pile', pos: [-36, 20], rot: 0 },
  { type: 'wood_pile', pos: [-116, 90], rot: Math.PI / 2 },
  { type: 'anvil_outdoor', pos: [26.3, 18], rot: -Math.PI / 2 },
  { type: 'scrap_pile', pos: [24.5, 21.5] },
  { type: 'hay_bale', pos: [-56.5, 12], variant: 0 },
  { type: 'hay_bale', pos: [-57, 14.2], variant: 1 },
  { type: 'hay_bale', pos: [-92, 108] },
  { type: 'hay_bale', pos: [-90.5, 110.2], variant: 1 },
  { type: 'hay_bale', pos: [-108, 120] },
  { type: 'trough', pos: [-61, 19], rot: Math.PI / 2 },
  { type: 'trough', pos: [-86, 118], rot: 0 },
  { type: 'well', pos: [-96, 92] },
  { type: 'beehive', pos: [-122, 112] },
  { type: 'beehive', pos: [-124, 114.5] },
  { type: 'beehive', pos: [-126, 117] },
  { type: 'beehive', pos: [-121, 116] },
  { type: 'chicken_coop', pos: [-92, 98], rot: -Math.PI / 2 },
  { type: 'scarecrow', pos: [-24, 62], rot: 0.5 },
  { type: 'scarecrow', pos: [-130, 76], rot: -0.4 },
  { type: 'laundry_line', pos: [-112, 85], rot: 0.2 },
  { type: 'laundry_line', pos: [-34, 39], rot: 1.4 },
  { type: 'boat', pos: [31.5, 80.5], rot: 0.3 },
  { type: 'fish_rack', pos: [11, 72], rot: 0 },
  { type: 'gravestone', pos: [-8, -46], variant: 0 },
  { type: 'gravestone', pos: [-11, -46], variant: 1 },
  { type: 'gravestone', pos: [-8, -50], variant: 2 },
  { type: 'gravestone', pos: [-11, -50.5], variant: 0 },
  { type: 'gravestone', pos: [-14, -48], variant: 1 },
  { type: 'stone_wall', pos: [0, 0], points: [[-16.5, -43], [-16.5, -55], [-4, -55], [-4, -52]], scale: 1.1 },
  { type: 'stone_wall', pos: [0, 0], points: [[-4, -44.5], [-4, -43], [-12, -43]], scale: 1.1 },
  // Zäune
  { type: 'fence', pos: [0, 0], points: [[-64, 9], [-64, 27], [-56, 27], [-56, 20]] },
  { type: 'fence', pos: [0, 0], points: [[-56, 17.5], [-56, 9], [-64, 9]] },
  { type: 'fence', pos: [0, 0], points: [[-22, 8.5], [-22, 18], [-14, 18], [-14, 8.5], [-17, 8.5]] },
  { type: 'fence', pos: [0, 0], points: [[-79.5, 118.8], [-67, 115], [-61, 147], [-91, 151], [-93, 123], [-82.6, 119.8]] },
  { type: 'fence', pos: [0, 0], points: [[-143, 62], [-119, 58], [-116, 86]] },
  { type: 'fence', pos: [0, 0], points: [[-7, 36.5], [6, 34.5], [8, 48.5], [-5, 50.5], [-7, 40]] },
  { type: 'hedge', pos: [0, 0], points: [[-60, -6], [-60, -25], [-40, -27]] },
  { type: 'hedge', pos: [0, 0], points: [[38, -22], [42, -32]] },
  { type: 'flower_bed', pos: [-19, -16.3], rot: 0 },
  { type: 'flower_bed', pos: [-1, 21.6], rot: Math.PI },
  { type: 'flower_bed', pos: [11, -21], rot: -0.83 },
  { type: 'signpost', pos: [84, 2.8], rot: Math.PI },
  { type: 'signpost', pos: [-10, 13.5], rot: 0.4 },
  { type: 'wayside_shrine', pos: [70, 9], rot: Math.PI },
  // Weiler Lindenbruch (Version 2.18): Dorflinde mit Rundbank, Brunnen, Garnleine, Weidezaun, Schlehenhag
  { type: 'linden_tree', pos: [-109.5, 31.5] },
  { type: 'well', pos: [-102.5, 25] },
  { type: 'laundry_line', pos: [-116.5, 35], rot: 1.45 },
  { type: 'chicken_coop', pos: [-114.5, 19.5], rot: 0 },
  { type: 'wood_pile', pos: [-99.5, 28.4], rot: 0 },
  { type: 'trough', pos: [-110, 41], rot: 0 },
  { type: 'hay_bale', pos: [-96.5, 42.5] },
  { type: 'flower_bed', pos: [-112.6, 23.2], rot: Math.PI / 2 },
  { type: 'signpost', pos: [-101.6, 2.9], rot: 0.5 },
  { type: 'fence', pos: [0, 0], points: [[-108, 38.5], [-117, 38.5], [-117.5, 55.5], [-92, 55.5], [-93, 38.5], [-103, 38.5]] },
  { type: 'hedge', pos: [0, 0], points: [[-127.5, 46.5], [-128.5, 54.5]] },
  { type: 'apple_tree', pos: [-126, 122] },
  { type: 'apple_tree', pos: [-132, 116] },
  { type: 'apple_tree', pos: [-118, 126] },
  { type: 'apple_tree', pos: [-130, 130] },
  { type: 'standing_stone', pos: [105 + 9, -75], rot: 0.2, variant: 0 },
  { type: 'standing_stone', pos: [105 + 4.5, -75 - 7.8], rot: 1.2, variant: 1 },
  { type: 'standing_stone', pos: [105 - 4.5, -75 - 7.8], rot: 2.1, variant: 2 },
  { type: 'standing_stone', pos: [105 - 9, -75], rot: 3.0, variant: 0 },
  { type: 'standing_stone', pos: [105 - 4.5, -75 + 7.8], rot: 4.0, variant: 1 },
  { type: 'standing_stone', pos: [105 + 4.5, -75 + 7.8], rot: 5.1, variant: 2 },
  { type: 'altar_stone', pos: [105, -75] },
  { type: 'mill_sacks', pos: [22.5, -36.2] },
  { id: 'mill.seat', type: 'log_seat', pos: [20.5, -35.6], rot: 0.4 },
  { type: 'cart', pos: [20, -44], rot: 0.3 },
  { type: 'cart_broken', pos: [-60, 68], rot: 2.4 },
  { type: 'rock_big', pos: [-70, 30], scale: 1.2 },
  { type: 'rock_big', pos: [60, -40], scale: 1.6 },
  { type: 'rock_big', pos: [96, -100], scale: 1.3 },
  { type: 'campfire_old', pos: [97, -60] },
  { type: 'castle_backdrop', pos: [-150, -300], scale: 1 },
  { type: 'mountains_backdrop', pos: [0, 0], scale: 1 },
  { type: 'brambles', id: 'ruin.brambles', pos: rp(9.6, -6), rot: 0, scale: 1 },
  ...RUIN_PROPS,
  ...ADVENTURE_PROPS,
];

// ───────────────────────────── Aufsammelbare Gegenstände ─────────────────────────────

export const PICKUPS: PickupDef[] = [
  // Glocke des Leithammels (q_wool), im hohen Gras am Rand zum Westhain
  { id: 'pk.sheep_bell', item: 'sheep_bell', qty: 1, area: A, pos: [-125.5, 50.5] },
  // Zunderschwamm an den Birken des Südforsts – 5 Fundorte (3 werden für q_coal benötigt)
  { id: 'pk.tinder.1', item: 'tinder', qty: 1, area: A, pos: [99, 93] },
  { id: 'pk.tinder.2', item: 'tinder', qty: 1, area: A, pos: [109, 91] },
  { id: 'pk.tinder.3', item: 'tinder', qty: 1, area: A, pos: [121, 87] },
  { id: 'pk.tinder.4', item: 'tinder', qty: 1, area: A, pos: [129, 93] },
  { id: 'pk.tinder.5', item: 'tinder', qty: 1, area: A, pos: [115, 99] },
  // Mondkraut – 9 Fundorte (5 werden für die Quest benötigt)
  { id: 'pk.moonwort.1', item: 'herb_moonwort', qty: 1, area: A, pos: [99, -69] },
  { id: 'pk.moonwort.2', item: 'herb_moonwort', qty: 1, area: A, pos: [111, -81] },
  { id: 'pk.moonwort.3', item: 'herb_moonwort', qty: 1, area: A, pos: [97, -83] },
  { id: 'pk.moonwort.4', item: 'herb_moonwort', qty: 1, area: A, pos: [113, -67] },
  { id: 'pk.moonwort.5', item: 'herb_moonwort', qty: 1, area: A, pos: [104, -88] },
  { id: 'pk.moonwort.6', item: 'herb_moonwort', qty: 1, area: A, pos: [89, -96] },
  { id: 'pk.moonwort.7', item: 'herb_moonwort', qty: 1, area: A, pos: [123, -58] },
  { id: 'pk.moonwort.8', item: 'herb_moonwort', qty: 1, area: A, pos: [80, -58] },
  { id: 'pk.moonwort.9', item: 'herb_moonwort', qty: 1, area: A, pos: [138, -98] },
  // Kräuter, Blumen, Pilze
  { id: 'pk.sage.1', item: 'herb_sage', qty: 1, area: A, pos: [-62, 32] },
  { id: 'pk.sage.2', item: 'herb_sage', qty: 1, area: A, pos: [62, 28] },
  { id: 'pk.sage.3', item: 'herb_sage', qty: 1, area: A, pos: [-82, -38] },
  { id: 'pk.sage.4', item: 'herb_sage', qty: 1, area: A, pos: [72, 58] },
  { id: 'pk.marigold.1', item: 'flower_marigold', qty: 1, area: A, pos: [-72, 42] },
  { id: 'pk.marigold.2', item: 'flower_marigold', qty: 1, area: A, pos: [52, -62] },
  { id: 'pk.marigold.3', item: 'flower_marigold', qty: 1, area: A, pos: [-42, 92] },
  { id: 'pk.mushroom.1', item: 'mushroom_forest', qty: 1, area: A, pos: [86, -110] },
  { id: 'pk.mushroom.2', item: 'mushroom_forest', qty: 2, area: A, pos: [131, -70] },
  { id: 'pk.mushroom.3', item: 'mushroom_forest', qty: 1, area: A, pos: [96, -128] },
  { id: 'pk.mushroom.4', item: 'mushroom_forest', qty: 1, area: A, pos: [150, -118] },
  { id: 'pk.mushroom.5', item: 'mushroom_forest', qty: 1, area: A, pos: [76, -44] },
  { id: 'pk.apple.1', item: 'apple', qty: 2, area: A, pos: [-125, 120.5] },
  { id: 'pk.apple.2', item: 'apple', qty: 1, area: A, pos: [-129, 128] },
  { id: 'pk.pearl.1', item: 'river_pearl', qty: 1, area: A, pos: [35.6, 40] },
  { id: 'pk.pearl.2', item: 'river_pearl', qty: 1, area: A, pos: [34.6, 112] },
  { id: 'pk.feather.1', item: 'feather', qty: 2, area: A, pos: [-95, 103] },
  { id: 'pk.iron.1', item: 'iron_ingot', qty: 1, area: A, pos: [25.6, 22.6] },
  { id: 'pk.coin.1', item: 'old_coin', qty: 1, area: A, pos: rp(-7, 6) },
  { id: 'pk.coin.2', item: 'old_coin', qty: 1, area: A, pos: rp(8, 3) },
  { id: 'pk.sickle', item: 'sickle', qty: 1, area: A, pos: [-91.2, 109], y: 0.95 },
  { id: 'pk.rope', item: 'rope', qty: 1, area: A, pos: [21.2, -34.4] },
];

// ───────────────────────────── Truhen & Behälter ─────────────────────────────

export const CHESTS: ChestDef[] = [
  { id: 'chest.ruin_cache', name: 'Verwitterte Truhe', area: A, pos: rp(10.5, -10), rot: Math.PI, contents: [{ id: 'old_coin', qty: 3 }, { id: 'amulet_bone', qty: 1 }, { id: 'potion_heal', qty: 1 }], model: 'chest' },
  { id: 'chest.hollow_stump', name: 'Hohler Baumstumpf', area: A, pos: [118, -64], rot: 0, contents: [{ id: 'gem_amber', qty: 1 }, { id: 'potion_stamina', qty: 1 }, { id: 'candle', qty: 2 }], model: 'crate' },
  { id: 'chest.driftwood', name: 'Angespülte Kiste', area: A, pos: [35.2, 96], rot: 0.4, contents: [{ id: 'rope', qty: 1 }, { id: 'iron_ingot', qty: 2 }, { id: 'apple', qty: 2 }], model: 'crate' },
  { id: 'chest.farm_feed', name: 'Futterkiste', area: A, pos: [-94, 113], rot: 0, contents: [{ id: 'apple', qty: 6 }], model: 'crate', ownerText: 'Die Futterkiste gehört Ida. Ohne zu fragen nimmst du hier nichts.' },
  { id: 'chest.mill_barrel', name: 'Mehlfass', area: A, pos: [21.2, -38.2], rot: 0, contents: [], model: 'barrel', ownerText: 'Wendels Mehlfass. Das ist nicht deins.' },
  { id: 'chest.goblin_camp', name: 'Kiste der Goblins', area: A, pos: cp(7.4, 3.6), rot: faceCamp(cp(7.4, 3.6)), contents: [{ id: 'goblin_orders', qty: 1 }, { id: 'old_coin', qty: 4 }, { id: 'potion_heal_small', qty: 1 }], model: 'crate' },
];

// ───────────────────────────── Lesbares ─────────────────────────────

export const READABLES: ReadableDef[] = [
  {
    id: 'read.notice_board', title: 'Bekanntmachungen des Dorfrats', area: A, pos: [-11, -5.2], rot: yawOf([-11, -5.2], [0, 0]), kind: 'board', modelless: true,
    text:
      'BEKANNTMACHUNG DES DORFRATES VON EICHENFURT\n\nSeit dem letzten Neumond werden bei der Alten Warte im Dämmerwald seltsame blaue Lichter gesehen. Der Rat bittet alle Bürger, die Ruine bis auf Weiteres zu meiden. Wer Mut und Verstand besitzt, melde sich bei Dorfvorsteher Aldric im Rathaus.\n\nGESUCHT: Frisches Mondkraut von der Mondlichtung. Gute Bezahlung. – Mirella Tauglanz, Kräuterstube\n\nDie Brückenzölle bleiben ausgesetzt, bis die Straße nach Hohenstein ausgebessert ist.\n\nMarkt ist an jedem Morgen. Wer Waren feilbietet, möge den Platz am Brunnen sauber halten.',
    effects: [{ type: 'setFlag', flag: 'rumor.ruin_lights' }, { type: 'setFlag', flag: 'rumor.moonwort' }],
  },
  {
    id: 'read.sign_crossroad', title: 'Wegweiser', area: A, pos: [84, 2.8], rot: Math.PI, kind: 'sign', modelless: true,
    text: '← Eichenfurt & Silberlaufbrücke\n\n↑ Dämmerwald · Mondlichtung · Alte Warte\n\n→ Hohenstein (zwei Tagesreisen – Straße wird ausgebessert)',
  },
  {
    id: 'read.sign_market', title: 'Wegweiser am Markt', area: A, pos: [-10, 13.5], rot: 0.4, kind: 'sign', modelless: true,
    text: '↙ Hof Grünwiese\n\n↓ Fischerhütte am Silberlauf\n\n→ Schmiede · Brücke · Dämmerwald\n\n↑ Tempel des Morgenlichts',
  },
  {
    id: 'read.sign_hamlet', title: 'Wegweiser nach Lindenbruch', area: A, pos: [-101.6, 2.9], rot: 0.5, kind: 'sign', modelless: true,
    text: '↓ Weiler Lindenbruch · Weberei Garnweber\n\n„Lindenbrucher Tuch – zweimal gewalkt.“\n\n→ Eichenfurt, eine halbe Meile',
  },
  {
    id: 'read.company_log', title: 'Reisebuch der Gefährten', area: A, pos: [66.9, 52.3], y: 0.62, rot: 0.3, kind: 'book',
    text:
      'REISEBUCH – geführt von Thorwall\n\nTag 41. Über den Westpass, einen Tag vor dem Steinschlag. Allanon ist als Erster losgegangen, als der Hang zu rieseln begann. Wir sind ihm nach.\n\nTag 43. Lager am Silberlauf, östlich der Brücke. Zuständig im Tal: ein Vorsteher, noch nicht gesprochen. Abmachung unter uns: Was am Feuer zugesagt wird, gilt.\n\nTag 44. Wer was tut. Yaevis liest die Wege im Dämmerwald. Tibba fragt auf dem Markt nach der alten Warte – nur wer selbst dort stand, zählt. Pelaios hat beim Krämer Seil besorgt und vorher geklärt, wer es bezahlt. Milo kennt nach einem Tag jeden zweiten Ausgang im Dorf. Lionora hat im Tempel eine Frage gestellt, auf die die Priesterin keine Antwort hatte. Allanon hat dem Müller geholfen, bevor der gefragt hat.\n\nTag 45. Fyra ist im Lager geblieben, während Yaevis im Wald war. Das ist neu.\n\nTag 46. Brückentafel gelesen: Zwerge vom Grauen Joch haben mitgebaut. Westpfeiler, dritte Fuge von unten sitzt anders. Milo soll sie sich ansehen.',
  },
  {
    id: 'read.sign_west', title: 'Warnschild', area: A, pos: [-150, 3.5], rot: Math.PI / 2, kind: 'sign',
    text: 'WESTPASS GESPERRT\n\nSteinschlag am Grauen Joch. Die Straße nach Westen ist bis zum Frühjahr unpassierbar.\n\n– Im Auftrag des Grafen von Hohenstein',
  },
  {
    id: 'read.sign_se', title: 'Meilenstein', area: A, pos: [156, 46], rot: -Math.PI / 2, kind: 'sign',
    text: 'HOHENSTEIN · 2 TAGESREISEN\n\nDie Brücke über die Klamm wird ausgebessert. Reisende werden gebeten, sich zu gedulden.',
  },
  {
    id: 'read.ruin_tablet', title: 'Verwitterte Steintafel', area: A, pos: rp(-5, 9.5), rot: Math.PI, kind: 'tablet',
    text:
      'Die Inschrift ist alt, doch die Runen sind tief in den Stein geschnitten:\n\n„Hier wacht Valdrun über das Tal. Wer das Siegel lösen will, wecke die Steine, wie die Nacht das Land erweckt:\n\nZuerst erwache der MOND, der über den Wipfeln steht.\nDann spreche der FLUSS, der im Mondlicht glänzt.\nZuletzt erhebe sich die EICHE, deren Wurzeln das Tal halten.\n\nWer die Ordnung bricht, den weist der Stein zurück.“',
    effects: [{ type: 'setFlag', flag: 'ruin.tablet_read' }],
  },
  {
    id: 'read.standing_stone', title: 'Der Mittelstein der Mondlichtung', area: A, pos: [105, -75], rot: 0, kind: 'tablet', modelless: true,
    text:
      'In den moosbewachsenen Altarstein sind schwache Zeichen gekratzt – halb elfisch, halb menschlich:\n\n„Wo der Mond die Erde küsst, wächst das Kraut des Vergessens. Pflücke nur, was du brauchst, und danke dem Wald.“\n\nDarunter, in jüngerer Schrift: „M. T. war hier – das Mondkraut blüht am Rand der Lichtung am schönsten.“',
  },
  {
    id: 'read.grave_founder', title: 'Grabstein', area: A, pos: [-8, -46], rot: 0, kind: 'tablet', modelless: true,
    text: 'Hier ruht HADMAR EICHENFURT,\nder an dieser Furt die erste Eiche pflanzte.\n\n„Ein Dorf ist so stark wie die Hände, die es halten.“',
  },
  {
    id: 'read.bridge_plaque', title: 'Bronzetafel an der Brücke', area: A, pos: [35.4, 8.6], rot: Math.PI / 2, kind: 'sign',
    text: 'SILBERLAUFBRÜCKE\n\nErrichtet von den Steinmetzen Eichenfurts und den Zwergen vom Grauen Joch, im 412. Jahr nach der Gründung.\n\nMöge sie jede Flut überdauern.',
  },
  {
    id: 'read.bounty_board', title: 'Kopfgeldtafel der Brückenwache', area: A, pos: [28.2, -0.8], rot: 0, kind: 'board', modelless: true,
    text:
      'KOPFGELDER – ausgehängt von der Brückenwache\n\nWÖLFE AM WESTHANG: Ein Rudel reißt Schafe auf Hof Grünwiese. Wer die Bestien vertreibt oder erlegt, melde sich bei Ida Grünwiese. Sie zahlt gut.\n\nDIE KRUMMZAHN-BANDE: Goblins überfallen Händlerkarren am Ostweg. Hinweise auf ihr Versteck und Beweise für ihr Ende an Rhogar Flammenschild am Wachturm. Der Dorfrat zahlt.\n\nKRABBELZEUG IM ALTEN STOLLEN: Aus dem verlassenen Silberstollen im Nordwald kriechen Ratten und Schlimmeres bis an meine Mühle. Wer den Stollen säubert, erhält 20 Gold. – Wendel Mahlstein, Müller',
    effects: [{ type: 'setFlag', flag: 'bounty.read' }],
  },
];

export const SPECIALS: SpecialDef[] = [
  // ───────── Questlinien der sieben Gefährten (Version 2.20) ─────────
  {
    // q_thorwall: die trocken gesetzte Fuge am westlichen Widerlager der Brücke
    id: 'chk.bridge_joint', kind: 'check', area: A, pos: [35.6, 3.3], rot: 0,
    label: 'Die dritte Fuge von unten',
    when: [{ quest: 'q_thorwall', stage: ['joint'] }],
    action: {
      id: 'chk.bridge_joint',
      prompt: 'Die dritte Fuge öffnen',
      ways: [
        { requires: [{ flag: 'milo.joint_tip' }], label: '[Milos Griff]' },
        { requires: [{ talent: 'steinkunde' }], label: '[Steinkunde]', text: 'Trocken gesetzt, ohne Kalk, und der Stein ist an der linken Kante blank gescheuert – der wurde geschoben, nicht gezogen. Du legst zwei Finger an und drückst seitwärts. Es klickt, und der Stein hebt sich einen Daumen breit aus der Mauer. Dahinter liegt, in Wachstuch gewickelt, ein Keil aus dunkler Bronze, über und über mit Zeichen bedeckt.' },
      ],
      successText: 'Nicht drücken – schieben, nach links, mit zwei Fingern. Es klickt, und der Stein hebt sich einen Daumen breit aus der Mauer, genau wie Milo gesagt hat. Dahinter liegt, in Wachstuch gewickelt, ein Keil aus dunkler Bronze, über und über mit Zeichen bedeckt.',
      blockedText: 'Alle anderen Fugen sind mit Kalk geschlossen; diese ist trocken gesetzt, im Moos zieht sich ein Haarriss um den Stein. Du drückst dagegen – nichts rührt sich. Mit Gewalt geht das nicht auf. Milo wüsste, wie man so etwas öffnet; wer sich mit Steinen auskennt, sähe es vielleicht selbst.',
      effects: [{ type: 'giveItem', item: 'rune_wedge' }, { type: 'setFlag', flag: 'q_thorwall.opened' }],
    },
  },
  // q_pelaios: drei Heringe auf der Wetterseite der Zelte
  ...([[0.24, 'q_pelaios.peg1', 'südlichen'], [1.74, 'q_pelaios.peg2', 'östlichen'], [4.51, 'q_pelaios.peg3', 'westlichen']] as const).map(([a, flag, side], i): SpecialDef => ({
    id: `chk.camp_peg${i + 1}`, kind: 'check', area: A, pos: campAt(a, 9.9), rot: 0,
    label: `Hering am ${side} Zelt`,
    when: [{ quest: 'q_pelaios', stage: ['pegs'] }, { notFlag: flag }],
    action: {
      id: `chk.camp_peg${i + 1}`,
      prompt: 'Den Hering nachschlagen',
      ways: [],
      successText: 'Der Hering hat sich im nassen Boden gehoben und steht schief. Du ziehst ihn, setzt ihn eine Handbreit weiter neu an und schlägst ihn mit einem Stein schräg gegen den Zug ein, bis nur noch der Kopf herausschaut. Die Leine singt, wenn du daran zupfst.',
      blockedText: 'Der Hering auf der Wetterseite hat sich gehoben, die Leine hängt durch. Beim nächsten Sturm hält das nicht – wer hier schläft, zahlt dafür, dass ihn niemand nachgeschlagen hat.',
      effects: [{ type: 'setFlag', flag }],
      xp: 0,
      channel: { seconds: 3, text: 'Du schlägst den Hering nach …' },
    },
  })),
  {
    // q_tibba: Tibbas Kreidezeichen am ersten Stein des Aufgangs zur Alten Warte
    id: 'chk.tibba_mark', kind: 'check', area: A, pos: [128, -130], rot: 0,
    label: 'Der erste Stein des Aufgangs',
    when: [{ quest: 'q_tibba', stage: ['mark'] }],
    action: {
      id: 'chk.tibba_mark',
      prompt: 'Tibbas Zeichen nachziehen',
      ways: [{ requires: [{ hasItem: 'chalk_sigil' }], label: '[Tibbas Kreide]' }],
      successText: 'Du ziehst das Zeichen in einem Zug auf den Stein, ohne abzusetzen. Einen Atemzug lang geschieht nichts. Dann wird die Kreidelinie an einer einzigen Stelle blass, als hätte jemand mit dem Daumen darübergewischt – oben links, wo zwei Striche sich kreuzen. Der Rest bleibt scharf, auch als du mit dem Ärmel darüberfährst.',
      blockedText: 'Ein flacher, moosfreier Stein am Fuß des Aufgangs – hier soll Tibbas Zeichen hin. Mit dem bloßen Finger lässt sich nichts nachziehen; dafür brauchst du die Kreide, die sie dir gegeben hat.',
      effects: [{ type: 'takeItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'q_tibba.marked' }],
      channel: { seconds: 4, text: 'Du ziehst das Zeichen nach, ohne abzusetzen …' },
    },
  },
  {
    // q_shaft (Version 2.22): Wetterschacht am Nordhang – erst finden, dann Pelaios’ Knotenseil am Pflock festmachen.
    // Danach ist der Schacht ein zweiter Zugang zum Stollen (portal.mine_shaft in index.ts).
    id: 'chk.air_shaft', kind: 'check', model: 'air_shaft', area: A, pos: AIR_SHAFT, rot: 0,
    label: 'Alte Bohlen im Farn',
    when: [{ quest: 'q_shaft', stage: ['find'] }],
    action: {
      id: 'chk.air_shaft',
      prompt: 'Nachsehen, woher es zieht',
      ways: [
        { requires: [{ hasItem: 'torch' }], label: '[Fackel]', text: 'Du hältst die Fackel dicht über den Farn. Die Flamme legt sich flach, als bliese jemand von unten dagegen – und zeigt genau auf ein Viereck aus alten Kanthölzern. Du hebst die bemoosten Bohlen eine nach der anderen ab. Darunter ist nur Schwarz, und es atmet kalt herauf.' },
        { requires: [{ talent: 'natur' }], label: '[Naturkunde]', text: 'Der Farn steht hier anders: Rings um eine Stelle liegen die Wedel nach außen, als wehte es aus dem Boden. Kein Reif, kein Tau, kein Spinnennetz. Du räumst das Laub beiseite und findest Kanthölzer und bemooste Bohlen. Darunter ist nur Schwarz, und es atmet kalt herauf.' },
        { requires: [{ talent: 'spuersinn' }], label: '[Spürsinn]', text: 'Du bleibst stehen und hörst zu. Unter dem Rauschen der Tannen liegt ein zweiter Ton, tiefer, wie ein Krug, über dessen Öffnung jemand bläst. Er kommt aus dem Boden. Du räumst Laub und bemooste Bohlen beiseite. Darunter ist nur Schwarz, und es atmet kalt herauf.' },
      ],
      successText: 'Der Wetterschacht: ein gemauerter Kamin, kaum schulterbreit, mit einem Rahmen aus Eichenholz. Ein Stein, den du hineinwirfst, schlägt nach vier Atemzügen auf. Ohne Seil kommt hier niemand hinunter – und erst recht nicht wieder herauf. Daneben steckt ein alter Eichenpflock im Hang.',
      blockedText: 'Farn, Laub, ein paar bemooste Bretter. Irgendwo hier zieht es kühl aus dem Hang, aber woher genau, lässt sich so nicht sagen. Milo hat es gesagt: Eine Fackelflamme zeigt, wohin die Luft geht. Oder man hat ein Auge für das, was im Farn nicht stimmt.',
      effects: [{ type: 'setFlag', flag: 'q_shaft.found' }],
      hideAfterSuccess: true,
      xp: 20,
    },
  },
  {
    id: 'chk.shaft_rope', kind: 'check', model: 'shaft_stake', area: A, pos: [AIR_SHAFT[0] + 1.2, AIR_SHAFT[1] + 0.6], rot: 0,
    label: 'Eichenpflock am Wetterschacht',
    when: [{ flag: 'q_shaft.found' }, { notFlag: 'q_shaft.roped' }],
    action: {
      id: 'chk.shaft_rope',
      prompt: 'Das Knotenseil festmachen',
      ways: [
        { requires: [{ hasItem: 'rope_knotted' }], label: '[Pelaios’ Knotenseil]', effects: [{ type: 'takeItem', item: 'rope_knotted' }] },
      ],
      successText: 'Zwei Schläge um den Pflock, das Ende zweimal durchgesteckt, so wie Pelaios es gezeigt hat. Du lässt das Seil in den Schacht laufen, Knoten um Knoten, bis es unten schlaff wird. Dann hängst du dich mit deinem ganzen Gewicht hinein. Es hält. Der Stollen hat einen zweiten Ausgang.',
      blockedText: 'Ein Pflock aus Eiche, so alt wie der Schacht und immer noch fest im Hang. Hier haben die Bergleute ihr Seil festgemacht. Ein gewöhnliches Seil wäre zu kurz und zu glatt für die Hände – Seile sind Pelaios’ Sache.',
      effects: [{ type: 'setFlag', flag: 'q_shaft.roped' }],
      channel: { seconds: 4, text: 'Du machst das Knotenseil fest …' },
      xp: 30,
    },
  },
  {
    // q_tracks (Version 2.22): Yaevis lässt das Mundloch lesen – drei Spuren, ohne Hürde (sie hat den Blick gezeigt)
    id: 'chk.mouth_tracks_in', kind: 'check', model: 'tracks_bare', area: A, pos: mf(3.2, -1.4), rot: MINE_GATE_ROT,
    label: 'Abdrücke am Gleis',
    when: [{ quest: 'q_tracks', stage: ['read'] }, { notFlag: 'q_tracks.in' }],
    action: {
      id: 'chk.mouth_tracks_in',
      prompt: 'Die Abdrücke lesen',
      ways: [],
      successText: 'Erst die Ränder, dann die Tiefe, dann das, was fehlt. Kleine nackte Füße, viele übereinander, immer zwischen den Schienen und nie daneben – wer hier geht, kennt den Weg im Dunkeln. Die Zehen drücken tiefer als die Fersen: Sie laufen hinein. Was fehlt: ein Zögern. Niemand bleibt vor dem Tor stehen.',
      blockedText: 'Der Boden zwischen den Schienen ist festgetreten. Etwas Kleines ist hier oft gegangen – du müsstest genauer hinsehen.',
      effects: [{ type: 'setFlag', flag: 'q_tracks.in' }],
      xp: 0,
    },
  },
  {
    id: 'chk.mouth_tracks_out', kind: 'check', model: 'tracks_load', area: A, pos: mf(7.5, 4.0), rot: 1.09,
    label: 'Abdrücke an der Halde',
    when: [{ quest: 'q_tracks', stage: ['read'] }, { notFlag: 'q_tracks.out' }],
    action: {
      id: 'chk.mouth_tracks_out',
      prompt: 'Die Abdrücke lesen',
      ways: [],
      successText: 'Dieselben kleinen Füße, aber hier drücken die Fersen tief in den Abraum, und die Schritte sind kurz: Wer das war, hat getragen. Die Spur kommt aus dem Wald und führt zum Tor, nicht umgekehrt. Sie holen nichts heraus. Sie bringen etwas hinein.',
      blockedText: 'Im losen Abraum halten sich Abdrücke gut. Etwas ist hier gegangen – du müsstest genauer hinsehen.',
      effects: [{ type: 'setFlag', flag: 'q_tracks.out' }],
      xp: 0,
    },
  },
  {
    id: 'chk.mouth_tracks_boots', kind: 'check', model: 'tracks_boots', area: A, pos: [-40.6, -85.6], rot: 0.43,
    label: 'Abdrücke am Pfad',
    when: [{ quest: 'q_tracks', stage: ['read'] }, { notFlag: 'q_tracks.boots' }],
    action: {
      id: 'chk.mouth_tracks_boots',
      prompt: 'Die Abdrücke lesen',
      ways: [],
      successText: 'Das sind keine kleinen Füße. Stiefel, genagelt, der rechte Absatz schief abgelaufen – und rechts daneben, bei jedem zweiten Schritt, ein rundes Loch von einem Stock. Die Spur kommt vom Dorf herauf und hört hier auf. Zwei Abdrücke stehen nebeneinander, tief, lange belastet, die Spitzen zum Tor. Dann dreht ein Fuß. Hier hat jemand angehalten und zurückgeschaut.',
      blockedText: 'Der Pfad ist an dieser Stelle weich. Jemand hat hier gestanden – du müsstest genauer hinsehen, um mehr zu sagen.',
      effects: [{ type: 'setFlag', flag: 'q_tracks.boots' }],
      xp: 0,
    },
  },
  {
    // q_yaevis: Fyras Spur am Ostufer – zwei Fährten, dann die Schlinge am Südforst
    id: 'chk.fyra_track1', kind: 'check', model: 'tracks', area: A, pos: [51.5, 58], rot: 0.4,
    label: 'Abdrücke im Uferschlamm',
    when: [{ quest: 'q_yaevis', stage: ['track'] }, { notFlag: 'q_yaevis.track1' }],
    action: {
      id: 'chk.fyra_track1',
      prompt: 'Die Abdrücke ansehen',
      ways: [],
      successText: 'Schmale Pfoten, die hintere genau im Abdruck der vorderen – eine Spur wie an einer Schnur gezogen, so wie Yaevis es beschrieben hat. Fyra ist hier ruhig gegangen, dicht am Wasser, flussabwärts. An einer Stelle hat sie getrunken.',
      blockedText: 'Zwischen den Binsen ist der Schlamm weich genug, um Abdrücke zu halten. Hier ist etwas Kleines am Wasser entlanggegangen – du müsstest genauer hinsehen, um zu erkennen, was.',
      effects: [{ type: 'setFlag', flag: 'q_yaevis.track1' }],
      xp: 0,
    },
  },
  {
    id: 'chk.fyra_track2', kind: 'check', model: 'tracks', area: A, pos: [49.5, 72], rot: -0.3,
    label: 'Aufgewühlter Schlamm am Ufer',
    when: [{ quest: 'q_yaevis', stage: ['track'] }, { notFlag: 'q_yaevis.track2' }],
    action: {
      id: 'chk.fyra_track2',
      prompt: 'Die Stelle ansehen',
      ways: [],
      successText: 'Hier ist etwas geschehen. Die Abdrücke stehen plötzlich weit auseinander, der Schlamm ist aufgerissen – Fyra ist aus dem Stand gesprungen und gerannt, weg vom Wasser, nach Südosten auf den Waldrand zu. Im Schilf daneben liegt ein abgebrochener Haselstecken mit einer Kerbe: Hier stand einmal eine Schlinge, und sie ist leer zugeschnappt.',
      blockedText: 'Der Schlamm ist an dieser Stelle aufgewühlt, das Schilf geknickt. Irgendetwas hat sich hier erschrocken – du müsstest genauer hinsehen, um zu erkennen, wohin es gelaufen ist.',
      effects: [{ type: 'setFlag', flag: 'q_yaevis.track2' }],
      xp: 0,
    },
  },
  {
    id: 'chk.fyra_snare', kind: 'check', model: 'fox_snare', area: A, pos: [56, 88], rot: 0.8,
    label: 'Fyra in der Schlinge',
    when: [{ quest: 'q_yaevis', stage: ['snare'] }],
    action: {
      id: 'chk.fyra_snare',
      prompt: 'Fyra befreien',
      ways: [
        { requires: [{ talent: 'natur' }], label: '[Naturkunde]', text: 'Du gehst nicht auf sie zu. Du setzt dich seitlich ins Gras, wendest den Blick ab und atmest langsam, so wie man es bei scheuem Wild tut. Fyra hört auf zu zerren. Nach einer Weile schiebt sie sich heran, so weit die Schlinge reicht, und legt die gefangene Pfote neben dein Knie. Der Draht ist schnell gelöst. Sie leckt sich die Pfote, sieht dich einen Herzschlag lang an – und ist fort, nach Norden, zum Lager.' },
        { requires: [], label: '[Erst hinsetzen]' },
      ],
      successText: 'Du erinnerst dich an Yaevis’ Worte und setzt dich erst hin, ein paar Schritte entfernt, ohne dich über sie zu beugen. Fyra faucht, zerrt, wird still. Es dauert lange. Dann kommt sie, so weit die Schlinge reicht, und hält dir die Pfote hin, als hätte sie es sich überlegt. Der Draht ist schnell gelöst. Sie leckt sich die Pfote, sieht dich einen Herzschlag lang an – und ist fort, nach Norden, zum Lager.',
      blockedText: 'Fyra hängt mit einer Vorderpfote in einer Hasenschlinge. Sobald du dich näherst, faucht sie und wirft sich gegen den Draht, dass er tiefer einschneidet. So geht es nicht – du müsstest es anders anfangen.',
      effects: [{ type: 'setFlag', flag: 'q_yaevis.freed' }],
      hideAfterSuccess: true,
      channel: { seconds: 6, text: 'Du setzt dich hin und wartest …' },
    },
  },
  {
    // q_allanon: vom Wegrand aus den Wolfspfad beobachten
    id: 'chk.wolf_watch', kind: 'check', area: A, pos: [-129.4, -5.6], rot: 0,
    label: 'Den Wolfspfad vom Wegrand aus beobachten',
    when: [{ quest: 'q_allanon', stage: ['watch'] }],
    action: {
      id: 'chk.wolf_watch',
      prompt: 'Stehen bleiben und den Hang beobachten',
      ways: [],
      successText: 'Du bleibst am Wegrand stehen, wie Allanon es wollte. Lange rührt sich nichts. Dann tritt oben am Hang eine graue Wölfin aus dem Farn und sieht dich an. Sie setzt die linke Vorderpfote nicht auf – sie lahmt. Hinter ihr bewegt sich der Farn: zwei Welpen, die sie mit der Schulter zurückschiebt. Sie steht nicht auf der Seite der Schafweide. Sie steht zwischen dem Pfad und ihren Jungen. Als du dich nicht bewegst, dreht sie sich um und verschwindet.',
      blockedText: 'Der Wolfspfad zieht sich von hier den Hang hinauf nach Nordwesten. Im Vorbeigehen ist dort nichts zu sehen – du müsstest stehen bleiben und warten.',
      effects: [{ type: 'setFlag', flag: 'q_allanon.watched' }],
      channel: { seconds: 6, text: 'Du bleibst am Wegrand stehen und siehst den Hang hinauf …' },
    },
  },
  // ── Angeln am Silberlauf (src/data/fishing.ts) ──
  ...fishingSpecials(A),
  { id: 'special.fountain', kind: 'fountain', area: A, pos: [0, 0], label: 'Aus dem Brunnen trinken' },
  { id: 'special.farm_well', kind: 'well', area: A, pos: [-96, 92], label: 'Wasser schöpfen' },
  { id: 'special.wayside_shrine', kind: 'shrine', area: A, pos: [70, 9], label: 'Am Wegschrein beten' },
  { id: 'rune.moon', kind: 'rune_stone', area: A, pos: rp(-5, -5), variant: 'moon', label: 'Runenstein des Mondes berühren' },
  { id: 'rune.river', kind: 'rune_stone', area: A, pos: rp(5, -5), variant: 'river', label: 'Runenstein des Flusses berühren' },
  { id: 'rune.oak', kind: 'rune_stone', area: A, pos: rp(0, 4), variant: 'oak', label: 'Runenstein der Eiche berühren' },
  { id: 'ruin.brambles', kind: 'brambles', area: A, pos: rp(9.6, -6), label: 'Dornenranken' },
  // ── Helden & Gefahren: Welt-Aktionen und Sonderobjekte im Außenbereich (SPEC_WELT §5.3) ──
  {
    id: 'chk.wolves_drive', kind: 'check', model: 'den', area: A, pos: [-132.4, -14.6], rot: yawOf([-132.4, -14.6], WOLF_DEN),
    label: 'Den Wolfsbau beobachten',
    // Gelöst wird das Rudel über Fähigkeiten und Gegenstände am Bau (SPEC_WELT §4.3) – hier nur Beobachtung und Hinweise
    action: {
      id: 'chk.wolves_watch',
      prompt: 'Den Wolfsbau aus der Deckung beobachten',
      ways: [],
      successText:
        'Zwei Wölfe dösen vor dem Bau unter der Felsnase, der graue Riese – Graufell – liegt abseits und hebt immer wieder witternd die Schnauze. Ein Rudel, das sich so sicher fühlt, wirst du nur auf drei Arten los: Mach ihm Angst, solange Graufell es sieht – Lärm, Feuer, Funkenpulver, ein Kampfschrei –, dann zieht es über die Berge. Oder nimm ihm den Hunger mit Fleischködern vor dem Bau, oder besänftige es mit einer sanften Gabe – dann bleibt es satt und friedlich. Und wenn sie dich bemerken: lauf, bis sie aufgeben.',
      blockedText: 'Von hier aus siehst du den Bau unter der Felsnase.',
      repeatable: true,
      xp: 10,
      when: [{ not: { encounterDone: 'enc.wolves_den' } }],
    },
  },
  {
    id: 'chk.farm_tracks', kind: 'check', model: 'tracks', area: A, pos: [-76, 132], rot: 1.33,
    label: 'Spuren untersuchen',
    action: {
      id: 'chk.farm_tracks',
      prompt: 'Die Spuren an der Weide untersuchen',
      ways: [
        { requires: [{ talent: 'faehrten' }], label: '[Fährtenlesen]' },
        { requires: [{ talent: 'tiere' }], label: '[Tierkunde]', text: 'Die Abdrücke sind tief und frisch, die Krallen gespreizt – ein Rudel auf der Jagd, angeführt von einem Tier, das größer ist als jeder Hofhund. Sie kamen und gingen über den Zaun nach Nordwesten, zum bewaldeten Westhang. Dort muss ihr Bau sein.' },
        { requires: [{ talent: 'natur' }], label: '[Naturkunde]', text: 'Geknickte Halme, Wolfshaar am Zaunpfahl, eine Spur zertretener Farne, die nach Nordwesten zum Westhang führt. Wölfe meiden offenes Land – ihr Bau liegt sicher dort oben unter den Tannen.' },
      ],
      successText: 'Große Pfotenabdrücke, mehrere Tiere, eines davon riesig. Sie führen unter dem Weidezaun hindurch nach Nordwesten – zum bewaldeten Westhang über der Weststraße. Dort muss ihr Bau sein.',
      blockedText: 'Hufe, Pfoten, zertretenes Gras – für dich ein einziges Durcheinander. Wer Fährten lesen kann oder sich mit Tieren und dem Wald auskennt, sähe hier mehr. Vielleicht weiß Ida, woher das Heulen kommt.',
      effects: [{ type: 'setFlag', flag: 'wolves.tracked' }],
    },
  },
  {
    // Mareks Salzwagen am Alten Zollhaus: steht erst da, wenn der Vertrag erneuert ist (engine/world.ts SHOW_FLAGS)
    id: 'obj.salt_wagon', kind: 'check', model: 'salt_wagon', area: A, pos: [133.2, 38.6], rot: 1.25,
    label: 'Mareks Salzwagen',
    when: [{ flag: 'ilvara.oath_done' }],
    action: {
      id: 'obj.salt_wagon',
      prompt: 'Den Salzwagen ansehen',
      ways: [{ requires: [{ flag: 'ilvara.oath_done' }], label: '[Ansehen]' }],
      successText: 'Ein schwerer Kastenwagen mit eisenbeschlagenen Rädern, die Plane fest verzurrt. Darunter Säcke, an denen graue Kruste klebt, und es riecht nach Rauchwurst. An der Bordwand ist mit Kreide ein Strich für jede Passüberquerung gezogen – der letzte ist frisch.',
      blockedText: 'Neben dem Zollhaus ist Platz für einen Wagen. Die Radspuren im Gras sind alt und halb zugewachsen – hier hat lange niemand gehalten.',
      repeatable: true,
    },
  },
  {
    // Den Kreis halten (nach q_oath): einmal am Tag das Moos von den Steinen bürsten – eine ruhige Nebentätigkeit
    id: 'chk.circle_tend', kind: 'check', area: A, pos: [140, 111.3], rot: 0,
    label: 'Steine des Kreises',
    when: [{ quest: 'q_oath', status: 'completed' }],
    action: {
      id: 'chk.circle_tend',
      prompt: 'Das Moos von den Steinen bürsten',
      ways: [
        {
          requires: [{ quest: 'q_oath', status: 'completed' }, { notFlag: 'daily.circle_tended' }], label: '[Den Kreis halten]',
          effects: [{ type: 'setFlag', flag: 'daily.circle_tended' }],
        },
      ],
      successText: 'Du gehst von Stein zu Stein und bürstest das Moos aus den Zeichen – mit der Bürste, nicht mit dem Messer. Es ist stille Arbeit. Als du fertig bist, steht der Wind anders, und für einen Augenblick riecht es nach Rauch aus einem Meiler, der gut zieht.',
      blockedText: 'Die Steine stehen still. Heute gibt es hier nichts zu tun – oder noch nichts, das dir jemand aufgetragen hätte.',
      repeatable: true,
      channel: { seconds: 5, text: 'Du bürstest das Moos von den Steinen …' },
      xp: 15,
    },
  },
  {
    // Steinkreis im Südforst (q_circle): die Inschrift des Mittelsteins mit dem Kohlestift abreiben
    id: 'chk.circle_stone', kind: 'check', model: 'stone_circle', area: A, pos: [140, 108], rot: 0.3,
    label: 'Mittelstein des Steinkreises',
    action: {
      id: 'chk.circle_stone',
      prompt: 'Die Inschrift des Mittelsteins abreiben',
      ways: [
        {
          requires: [{ hasItem: 'charcoal_stick' }, { talent: 'geschichte' }], label: '[Kohlestift · Geschichte]',
          text: 'Du legst das Pergament an und reibst mit der flachen Kohle darüber. Linie um Linie tritt hervor – keine Runen, sondern die eckige Schrift der ersten Siedler, wie sie auch am Fundament des Rathauses steht. Ein Vertrag, kein Zauber: zwei Spalten, zwei Parteien. Lesen kannst du nur einzelne Wörter: Feuer. Wald. Bis hierher.',
        },
        {
          requires: [{ hasItem: 'charcoal_stick' }, { talent: 'arkanes' }], label: '[Kohlestift · Arkanes]',
          text: 'Du legst das Pergament an und reibst mit der flachen Kohle darüber. Keine Magie im Stein, das spürst du sofort – nur sehr altes Einverständnis. Wer immer das hier eingeschlagen hat, wollte nichts bannen, sondern etwas festhalten. Die Zeichen treten sauber hervor.',
        },
        { requires: [{ hasItem: 'charcoal_stick' }], label: '[Kohlestift]' },
      ],
      successText: 'Du legst das Pergament an den Mittelstein und reibst mit der flachen Kohle darüber. Unter dem Moos treten Zeichen hervor, Reihe um Reihe, in zwei Spalten. Lesen kannst du sie nicht – aber jetzt kannst du sie mitnehmen.',
      blockedText: 'Acht Steine im Kreis, einer in der Mitte. Unter Moos und Flechten ist etwas eingeschlagen, zu flach und zu verwittert, um es mit bloßem Auge zu lesen. Man müsste es abreiben – mit Kohle und Pergament.',
      effects: [{ type: 'giveItem', item: 'stone_rubbing' }, { type: 'setFlag', flag: 'q_circle.rubbed' }],
    },
  },
  {
    // Kohlenmeiler der Köhlerei (q_coal): mit Zunderschwamm neu entzünden, sobald drei Stück gesammelt sind
    id: 'chk.kiln', kind: 'check', model: 'charcoal_kiln', area: A, pos: [120, 60], rot: 0.4,
    label: 'Kohlenmeiler',
    action: {
      id: 'chk.kiln',
      prompt: 'Den Meiler neu entzünden',
      ways: [
        {
          requires: [{ quest: 'q_coal', status: 'active' }, { quest: 'q_coal', stage: ['light'] }, { talent: 'natur' }], label: '[Zunderschwamm · Naturkunde]',
          text: 'Du schneidest den Zunderschwamm in Streifen, klopfst ihn weich und schiebst ihn tief in den Zündschacht, dorthin, wo das Holz noch trocken ist. Ein Funke, ein langer Atemzug – dann zieht der Meiler, als hätte er nur auf jemanden gewartet, der weiß, wo er anfangen muss. Aus den Rauchlöchern steigt dünner, weißer Rauch.',
        },
        { requires: [{ quest: 'q_coal', status: 'active' }, { quest: 'q_coal', stage: ['light'] }], label: '[Zunderschwamm]' },
      ],
      successText: 'Du stopfst den Zunderschwamm in den Zündschacht und schlägst Funken, bis er glimmt. Lange geschieht nichts. Dann knackt es tief im Meiler, und aus den Rauchlöchern steigt dünner, weißer Rauch. Er zieht wieder.',
      blockedText: 'Der Meiler ist kalt. Unter der Erddecke liegt das Holz dicht gepackt, aber der Zündschacht ist nass und schwarz. Ohne guten Zunder bekommt den niemand wieder in Gang.',
      effects: [{ type: 'takeItem', item: 'tinder', qty: 3 }, { type: 'setFlag', flag: 'q_coal.lit' }],
    },
  },
  {
    id: 'chk.cart_tracks', kind: 'check', model: 'cart_wreck', area: A, pos: [80.2, -5.6], rot: 0.35,
    label: 'Den überfallenen Karren untersuchen',
    action: {
      id: 'chk.cart_tracks',
      prompt: 'Den überfallenen Karren untersuchen',
      ways: [
        { requires: [{ talent: 'faehrten' }], label: '[Fährtenlesen]' },
        { requires: [{ talent: 'spuersinn' }], label: '[Spürsinn]', text: 'Unter dem Kutschbock steckt ein krummer, schwarz gefiederter Pfeil, und im Graben liegt ein abgerissener Fetzen Flickenleder – Goblinzeug. Eine Spur verstreuter Kerzen führt nach Norden, den Waldweg hinauf und dann ostwärts in den Dämmerwald.' },
      ],
      successText: 'Krumme, schwarz gefiederte Pfeile im Holz, kleine nackte Fußabdrücke im Staub – Goblins. Die Spur der geplünderten Kisten führt nach Norden, den Waldweg hinauf und dann ostwärts in den Dämmerwald.',
      blockedText: 'Zerbrochene Bretter, verstreute Ware, zertrampelter Boden – für dich verraten die Spuren nichts. Wer Fährten lesen kann oder ein scharfes Auge hat, fände hier mehr. Pip, der Stallbursche, hört angeblich alles, was auf den Straßen geschieht.',
      effects: [{ type: 'setFlag', flag: 'goblins.tracked' }],
    },
  },
  {
    id: 'ruin.bones', kind: 'bones', area: A, pos: rp(-8, 1), rot: 0.6,
    label: 'Knochenhaufen',
    // Ritus (SPEC_WELT §6, q_undead): jede Figur mit dem geweihten Öl, nachts; das Spiel lässt ihn 6 s dauern
    // (Unterbrechung durch Berührung) – die Skelette müssen dabei auf Abstand gehalten werden.
    action: {
      id: 'chk.ruin_rite',
      prompt: 'Die Gebeine mit geweihtem Öl salben und den Ritus sprechen',
      ways: [{ requires: [{ hasItem: 'sacred_oil' }, { hour: [20, 5] }], label: '[Geweihtes Öl]' }],
      successText:
        'Du gießt Elinors Öl über die Gebeine und sprichst die Worte der Morgenandacht. Eine Flamme, hell wie der Morgen, läuft über die Knochen – und rings im Hof sinken die Toten in sich zusammen, einer nach dem anderen, still und friedlich, als hätten sie nur auf diese Worte gewartet.',
      blockedText:
        'Kälte kriecht um die Gebeine wie Nebel. Der Ritus braucht das geweihte Öl aus dem Tempel – und er gelingt nur, wenn die Toten wach sind: nach Sonnenuntergang, zwischen acht Uhr abends und fünf Uhr früh.',
      effects: [
        { type: 'takeItem', item: 'sacred_oil' },
        { type: 'setFlag', flag: 'undead.rite_done' },
        { type: 'resolveGroup', encounter: 'enc.ruin_night', how: 'rite' },
      ],
      when: [{ flag: 'ruin.amulet_taken' }, { notFlag: 'undead.rite_done' }],
      hideAfterSuccess: true,
      xp: 0,
    },
  },
];

// ───────────────────────────── Orte (Entdeckung, Questziele, Karte) ─────────────────────────────

export const LOCATIONS: LocationDef[] = [
  { id: 'loc.village', name: 'Eichenfurt', area: A, pos: [0, -5], radius: 55, mapLabel: true },
  { id: 'loc.market', name: 'Marktplatz', area: A, pos: [0, 0], radius: 14 },
  { id: 'loc.bridge', name: 'Silberlaufbrücke', area: A, pos: [46, 6], radius: 12, mapLabel: true },
  { id: 'loc.mill', name: 'Wassermühle', area: A, pos: [29, -40], radius: 12, mapLabel: true },
  { id: 'loc.forest', name: 'Dämmerwald', area: A, pos: [132, -40], radius: 48, mapLabel: true },
  { id: 'loc.clearing', name: 'Mondlichtung', area: A, pos: [105, -75], radius: 17, mapLabel: true },
  { id: 'loc.ruin', name: 'Alte Warte', area: A, pos: RUIN, radius: 19, mapLabel: true },
  { id: 'loc.farm', name: 'Hof Grünwiese', area: A, pos: [-104, 102], radius: 28, mapLabel: true },
  { id: 'loc.fisher', name: 'Fischerhütte', area: A, pos: [18, 77], radius: 12, mapLabel: true },
  { id: 'loc.fields', name: 'Eichenfurter Felder', area: A, pos: [-30, 70], radius: 22, mapLabel: true },
  { id: 'loc.temple', name: 'Tempel des Morgenlichts', area: A, pos: [4, -50], radius: 12 },
  { id: 'loc.wolfden', name: 'Wolfsbau', area: A, pos: WOLF_DEN, radius: 14, mapLabel: true },
  { id: 'loc.goblin_camp', name: 'Goblinlager', area: A, pos: GOBLIN_CAMP, radius: 16, mapLabel: true },
  { id: 'loc.mine', name: 'Alter Silberstollen', area: A, pos: [-44, -96], radius: 12, mapLabel: true },
  { id: 'loc.hamlet', name: 'Weiler Lindenbruch', area: A, pos: [-109, 28], radius: 16, mapLabel: true },
  { id: 'loc.camp', name: 'Lager der Gefährten', area: A, pos: CAMP, radius: 13, mapLabel: true },
  { id: 'loc.koehlerei', name: 'Köhlerei am Südforst', area: A, pos: [115, 61], radius: 14, mapLabel: true },
  { id: 'loc.stonecircle', name: 'Steinkreis im Südforst', area: A, pos: [140, 108], radius: 11, mapLabel: true },
  { id: 'loc.tollhouse', name: 'Altes Zollhaus', area: A, pos: [141, 32], radius: 11, mapLabel: true },
];

// ───────────────────────────── Navigationsknoten ─────────────────────────────

const nav = (id: string, x: number, z: number, yaw?: number): NavNodeDef => ({ id, area: A, pos: [x, z], yaw });

export const EXTERIOR_NAV: NavNodeDef[] = [
  // Marktplatz (Brunnen in der Mitte ist ein Hindernis)
  nav('market.n', 0, -9), nav('market.s', 0, 9.5), nav('market.e', 9.5, 0), nav('market.w', -9.5, 0),
  nav('market.ne', 6.8, -6.8), nav('market.nw', -6.8, -6.8), nav('market.se', 6.5, 7), nav('market.sw', -6.5, 7),
  nav('market.stall1', -10.2, 6.2, yawOf([-10.2, 6.2], [0, 0])),
  nav('market.stall2', 10.2, 7.4, yawOf([10.2, 7.4], [0, 0])),
  nav('market.fountain_rest', 3.2, 2.6, yawOf([3.2, 2.6], [8, 8])),
  // Version 2.24: Kundenplätze vor dem Gemüse- und dem Tuchstand (wer kauft, steht davor – nicht in der Händlerin) und
  // ein Sitzplatz auf der Bank an der Südseite des Marktes
  nav('market.stall1_front', -7.0, 4.1, yawOf([-7.0, 4.1], [-8.5, 5])),
  nav('market.stall2_front', 7.1, 5.0, yawOf([7.1, 5.0], [8.5, 6])),
  { ...nav('market.bench', 6, 11.5, Math.PI), y: 0.45 },
  // Hauptstraße West
  nav('road.w1', -22, 0.5), nav('road.w2', -36, 0.5), nav('road.w3', -52, 0.5), nav('road.w4', -70, 0), nav('road.w5', -90, 0), nav('road.w6', -115, -1),
  // Hauptstraße Ost + Brücke
  nav('road.e1', 18, 1.8), nav('road.e2', 28, 4.4), nav('bridge.w', 34, 6), nav('bridge.mid', 46, 6), nav('bridge.e', 58, 6),
  nav('bridge.guard', 32.5, 9.2, Math.PI / 2), nav('road.e3', 70, 3.6), nav('road.fork', 85, -1),
  nav('road.se1', 104, 13), nav('road.se2', 130, 30),
  // Wald, Lichtung, Ruine
  nav('hamlet.l1', -105, 8), nav('hamlet.yard', -107, 24), { ...nav('hamlet.bench', -109.5, 30.35, Math.PI), y: 0.47, swivel: true }, nav('hamlet.linden', -111.4, 29.9, yawOf([-111.4, 29.9], [-109.5, 31.5])), nav('hamlet.gate', -105.5, 38.5), nav('hamlet.meadow', -104, 46, 0.4),
  nav('hamlet.meadow_w', -112, 47, -1.2), nav('hamlet.meadow_s', -102, 52, 2.6),
  // Lager der Gefährten: Pfad, sieben Plätze am Feuer, sieben Schlafrollen, Ausguck, Ufer, Vorräte, Leseplatz
  // Begegnungen: Allanon räumt morgens die Weststraße frei (erste Figur nach dem Spielstart), Thorwall und Milo an der Brückenfuge
  nav('road.branch', -71, 1.7, -Math.PI / 2), nav('bridge.joint_t', 33.6, 2.3, 1.2), nav('bridge.joint_m', 35.0, 1.5, 0.3),
  nav('camp.t1', 66.2, 16), nav('camp.t2', 65.6, 28), nav('camp.gate', 64.3, 38),
  // Plätze am Feuer: je ein Sitzklotz (CAMP_PROPS), Sitzhöhe 0,45 m
  ...Array.from({ length: 7 }, (_, i): NavNodeDef => { const p = campAt((i / 7) * Math.PI * 2, 3.0); return { ...nav(`camp.f${i + 1}`, p[0], p[1], towardCamp(p)), y: 0.45, swivel: true }; }),
  ...CAMP_BEDS.map(([a, r], i): NavNodeDef => { const p = campAt(a, r); return { id: `camp.b${i + 1}`, area: A, pos: p, yaw: towardCamp(p), y: 0.06 }; }),
  nav('camp.lookout', 71.5, 37.5, 2.4), nav('camp.bank', 52.5, 46.5, -Math.PI / 2), nav('camp.store', 60.4, 51.2, -2.2), nav('camp.read', 68.6, 51.4, 0.6),
  nav('koehler.p0', 104, 14), nav('koehler.p1', 108.5, 30), nav('koehler.p2', 110.5, 48), nav('koehler.yard', 114, 57.5),
  nav('koehler.kiln', 118.2, 59.4, yawOf([118.2, 59.4], [120, 60])),
  nav('toll.r1', 118, 23), nav('toll.r2', 133, 33), nav('toll.yard', 141, 36), nav('toll.gate', 146.5, 39.2, Math.PI),
  nav('toll.cart', 136.2, 37.6, Math.PI),
  nav('circle.inner', 138.2, 106.3, yawOf([138.2, 106.3], [133, 100])),
  nav('circle.t1', 119, 76), nav('circle.t2', 127, 92), nav('circle.edge', 136.5, 104.5),
  nav('forest.r1', 91, -20), nav('forest.r2', 96, -42), nav('forest.r3', 100, -58),
  nav('clearing.c', 102, -70, 0.3), nav('clearing.n', 107, -86), nav('clearing.herbs', 110, -78, 1),
  nav('ruin.p1', 113, -102), nav('ruin.p2', 119, -116), nav('ruin.gate', 126.5, -127), nav('ruin.court', 126, -134),
  // Gassen
  nav('temple.lane', 3.8, -27), nav('temple.front', 4, -39.2, Math.PI),
  nav('tavern.front', -9, -15, 0), nav('tavern.bench', -14.5, -14.9, 0),
  nav('nw.1', -20.6, -14), nav('nw.2', -21, -30), nav('nw.3', -23, -39),
  nav('mill.1', 26, -12), nav('mill.2', 25, -27), nav('mill.work', 22.6, -38.2, -Math.PI / 2), nav('mill.door', 23.6, -40),
  // Version 2.24: Wendels Mittagsplatz – ein Klotz am Mühlweg (der Heimweg dauerte länger als die Pause)
  { ...nav('mill.rest', 20.5, -35.6, Math.PI / 2), y: 0.45, swivel: true },
  nav('farm.r1', -15, 27), nav('farm.r2', -26, 40), nav('farm.r3', -46, 57), nav('farm.r4', -70, 75), nav('farm.r5', -88, 88),
  nav('farm.yard', -100, 98), nav('farm.field', -128, 74, 0.6), nav('farm.field2', -131, 98, 1.5), nav('farm.beehives', -119, 112, -2.2),
  nav('farm.pasture', -80, 128),
  nav('fields.v1', -22, 62, 0.8), nav('fields.v2', -48, 86, -0.6), nav('fields.veg', 0, 43, 0.2),
  nav('fisher.l1', 10, 30), nav('fisher.l2', 13, 50), nav('fisher.l3', 14, 66), nav('fisher.door', 19.4, 77),
  nav('fisher.pier', 28.6, 77, Math.PI / 2),
  nav('stable.front', -50, 10.4, Math.PI), nav('stable.paddock', -60, 18, -Math.PI / 2),
  nav('herb_garden', -18, 13, Math.PI / 2), nav('herbal.front', -28, 9.4),
  nav('smithy.front', 19, 10.8), nav('smithy.yard', 25, 16.5, -Math.PI / 2),
  nav('village.s', 3, 22), nav('village.sw', -16, 12),
  nav('watch.patrol1', -60, 2), nav('watch.patrol2', 22, -20), nav('watch.patrol3', -10, 30),
  nav('cemetery', -9, -48.2, Math.PI),
  // Zusatzknoten (Wegfindung um Hindernisse, Tore)
  nav('road.se1b', 117, 22), nav('farm.r2b', -35, 50), nav('farm.cart', -58.8, 69.6),
  nav('fields.veg_gate', -9, 38.2), nav('stable.paddock_gate', -55, 19.3), nav('stable.back', -42, 22),
  // Version 2.24: Wegpunkte um Hausecken – vorher führte der Weg vom Stall zur Koppel und von der Schmiede in den
  // Schmiedehof außen um das halbe Viertel (43 statt 27 bzw. 27 statt 12 Spielminuten)
  nav('stable.corner', -43.0, 10.4), nav('smithy.corner', 25.3, 11.0),
  nav('cemetery.gate', -14.2, -41.6), nav('cemetery.path', -12.4, -47.2),
  nav('farm.pasture_gate', -80.5, 116), nav('farm.barnyard', -88, 106),
  // Weg zum Silberstollen (Türknoten `door.mine.out` vor dem Gittertor)
  nav('mine.path0', -30.6, -42.6), nav('mine.path1', -33.4, -55), nav('mine.path2', -35.6, -71), nav('mine.path3', -41.4, -87.4),
  nav('door.mine.out', ...mf(1.8, 0), MINE_GATE_ROT),
  // Version 2.22: Yaevis’ Nachtwache am Pfad (dort, wo Aldric stand) und Allanons Warteplatz an der Laterne
  nav('mine.watch', -39.4, -84.2, -2.7), nav('mine.wait', ...mf(3.4, -2.6), MINE_GATE_ROT),
];

/** Unsichtbare „Zuhause“-Knoten: NPCs, die dorthin gehen, verschwinden im Haus. */
export const OFFSTAGE_HOMES: { node: string; building: string }[] = [
  { node: 'home.house_rosa', building: 'house_rosa' },
  { node: 'home.house_thorgrim', building: 'house_thorgrim' },
  { node: 'home.farmhouse', building: 'farmhouse' },
  { node: 'home.stable', building: 'stable' },
  { node: 'home.watchtower', building: 'watchtower' },
  { node: 'home.fisher_hut', building: 'fisher_hut' },
];

/** Nutztiere: Pferde auf der Koppel am Stall, Schafe auf der Weide und Hühner auf dem Hof Grünwiese */
export const HERDS: { kind: 'horse' | 'sheep' | 'chicken' | 'fox'; area: Vec2[]; count: number }[] = [
  { kind: 'horse', area: [[-63.3, 10], [-56.7, 10], [-56.7, 26], [-63.3, 26]], count: 3 },
  { kind: 'sheep', area: [[-90, 125], [-69, 118], [-64, 145], [-89, 148.5]], count: 7 },
  // Lager der Gefährten: Fyra, die Füchsin (gehört zu Yaevis)
  { kind: 'fox', area: [[55, 38.5], [73, 38.5], [73.5, 54.5], [54, 54.5]], count: 1 },
  // Weiler Lindenbruch: Almas Herde auf der Weide, Hühner im Hof
  { kind: 'sheep', area: [[-115, 41], [-95, 41], [-94.5, 53.5], [-115.5, 53.5]], count: 6 },
  { kind: 'chicken', area: [[-112, 21], [-105, 21], [-105, 29], [-112, 29]], count: 5 },
  { kind: 'chicken', area: [[-100, 99.5], [-94.5, 99.5], [-94.5, 107], [-100, 107]], count: 6 },
];

/** Startpunkt eines neuen Spiels: auf der Weststraße kurz vor dem Dorf */
export const START_SPAWN = { id: 'spawn.start', area: A, pos: [-78, 0.5] as Vec2, yaw: Math.PI / 2 };
