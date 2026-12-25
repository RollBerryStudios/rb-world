import * as THREE from 'three';
import { v3 } from '../character/meshBuilder';
import type { MonsterModelKind } from '../../data/types';
import { CreatureRig, type BoneDef } from './rig';
import { ProcCreature, bell, damp, smooth01, type ActionTiming } from './procBase';
import type { CreatureAction, CreatureUpdateInput } from './types';
import type { DetailTier } from './detail';
import { sculptStep } from './sculpt';
import { ABD, BODY, EYES, FANG_L, FANG_R, PALP_L, PALP_R, ROOT, SPIDER_SPECS, buildSpider, legBone, spiderParts, type SpiderSpec } from './spider_body';

/**
 * Spinnen: Wolfsspinne (Spannweite 1,2 m) und Riesenspinne (2,4 m).
 * Skelett mit 8 Beinen à 3 Segmenten (IK), Kopfbruststück, Hinterleib (Spinnwarzen = Mündung für Netze),
 * Kieferklauen und Taster. Wechselnder Vierfüßergang, Drohgebärde, Biss, Netz, Tod mit eingerollten Beinen.
 */

/** Ruhelage eines Beins (Riesenspinne, S = 1): Winkel ab vorn, Reichweite */
const LEG_LAYOUT: { ang: number; reach: number }[] = [
  { ang: 0.42, reach: 1.08 },
  { ang: 1.1, reach: 0.96 },
  { ang: 1.95, reach: 0.86 },
  { ang: 2.62, reach: 1.0 },
];
const BODY_Y = 0.42;
const BODY_C = new THREE.Vector3(0, BODY_Y, 0.12);

function legRest(i: number, S: number): THREE.Vector3[] {
  const side = i < 4 ? 1 : -1;
  const L = LEG_LAYOUT[i % 4];
  const d = v3(Math.sin(L.ang) * side, 0, Math.cos(L.ang));
  const base = BODY_C.clone().addScaledVector(d, 0.13).setY(BODY_Y - 0.01);
  const at = (h: number, y: number) => base.clone().addScaledVector(d, h * L.reach).setY(y);
  return [base, at(0.36, 0.74), at(0.78, 0.2), at(0.98, 0.0)].map((p) => p.multiplyScalar(S));
}

function buildRig(S: number): CreatureRig {
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x * S, y * S, z * S);
  const defs: BoneDef[] = [
    { name: 'root', parent: -1, pos: new THREE.Vector3() },
    { name: 'body', parent: ROOT, pos: P(0, BODY_Y, 0.12) },
    { name: 'abdomen', parent: BODY, pos: P(0, 0.47, -0.12) },
    { name: 'fang.L', parent: BODY, pos: P(0.045, 0.37, 0.32) },
    { name: 'fang.R', parent: BODY, pos: P(-0.045, 0.37, 0.32) },
    { name: 'palp.L', parent: BODY, pos: P(0.075, 0.37, 0.3) },
    { name: 'palp.R', parent: BODY, pos: P(-0.075, 0.37, 0.3) },
    { name: 'eyes', parent: BODY, pos: P(0, 0.49, 0.3) },
  ];
  for (let i = 0; i < 8; i++) {
    const pts = legRest(i, S);
    for (let k = 0; k < 4; k++) defs.push({ name: `leg${i}.${k}`, parent: k === 0 ? BODY : legBone(i, k - 1), pos: pts[k] });
  }
  return new CreatureRig(defs);
}

/** Nur Geometrie bauen (Tests, Budgetprüfung) */
export function spiderGeometry(kind: 'spider' | 'spider_small', tier: DetailTier): THREE.BufferGeometry {
  const sp = SPIDER_SPECS[kind];
  return buildSpider(sp, buildRig(sp.S), tier, `spider:${kind}:${tier}`);
}

// ───────────────────────────── Kreatur ─────────────────────────────

interface Params {
  rear: number;
  low: number;
  curl: number;
  splay: number;
  tremble: number;
  struggle: number;
  eyes: number;
}

/** Laufgruppen des wechselnden Vierfüßergangs (L1 R2 L3 R4 / R1 L2 R3 L4) */
const GAIT_OFF = [0, 0.5, 0.04, 0.54, 0.5, 0.02, 0.52, 0.06];

const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _tars = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ankle = new THREE.Vector3();

export class Spider extends ProcCreature {
  readonly kind: MonsterModelKind;
  private sp: SpiderSpec;
  private phase = 0;
  private P: Params = { rear: 0, low: 0, curl: 0, splay: 0, tremble: 0, struggle: 0, eyes: 1 };
  private restDirs: THREE.Vector3[] = [];
  private tap = 0;
  private tapTimer = 3;
  private headOff = new THREE.Vector3();
  private muzzleOff = new THREE.Vector3();

  constructor(kind: 'spider' | 'spider_small', seed: number) {
    super(seed);
    this.kind = kind;
    const sp = SPIDER_SPECS[kind];
    this.sp = sp;
    const rig = buildRig(sp.S);
    const tint = new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 5.17) % 1));
    this.init('spider:' + kind, rig, (tier) => buildSpider(sp, rig, tier, `spider:${kind}:${tier}`), 'chitin', tint, (tier, ms) => sculptStep(`spider:${kind}:${tier}`, () => spiderParts(sp, tier), ms));
    const S = sp.S;
    this.dims = { height: 0.6 * S, radius: 0.9 * S, eyeHeight: 0.5 * S };
    for (let i = 0; i < rig.n; i++) {
      const p = rig.parent[i];
      this.restDirs.push(p >= 0 ? rig.rest[i].clone().sub(rig.rest[p]).normalize() : new THREE.Vector3(0, 1, 0));
    }
    this.headOff.set(0, 0.06 * S, 0.14 * S);
    this.muzzleOff.set(0, -0.04 * S, -0.68 * S);
    this.snapState();
    this.update(0, { speed: 0, running: false, combat: false });
  }

  protected timing(action: CreatureAction): ActionTiming {
    switch (action) {
      case 'attack':
        return { dur: 0.8, impact: 0.4 };
      case 'attack2':
        return { dur: 0.9, impact: 0.46 };
      case 'web':
      case 'shoot':
      case 'cast':
        return { dur: 1.1, impact: 0.6 };
      case 'hit':
        return { dur: 0.45, impact: 0.03 };
      case 'dodge':
        return { dur: 0.5, impact: 0.15 };
      case 'death':
        return { dur: 1.2, impact: 0.7 };
      case 'roar':
        return { dur: 1.3, impact: 0.4 };
    }
  }

  protected headBone() {
    return { bone: BODY, offset: this.headOff };
  }

  protected muzzleBone() {
    return { bone: ABD, offset: this.muzzleOff };
  }

  protected snapState(): void {
    Object.assign(this.P, this.targets());
  }

  private targets(): Params {
    const t: Params = { rear: 0.25 * this.combatW, low: 0, curl: 0, splay: 0, tremble: 0, struggle: 0, eyes: 1 };
    if (this.dead) return { ...t, rear: 0, curl: 1, low: 1, eyes: 0.15 };
    switch (this.status) {
      case 'asleep':
        return { ...t, rear: 0, low: 0.9, curl: 0.45, eyes: 0.3 };
      case 'prone':
        return { ...t, rear: 0, low: 1, splay: 1, struggle: 0.2 };
      case 'frightened':
        return { ...t, rear: 0, low: 0.5, curl: 0.3, tremble: 1 };
      case 'restrained':
        return { ...t, rear: 0, low: 0.4, struggle: 1 };
      default:
        return t;
    }
  }

  protected pose(dt: number, _input: CreatureUpdateInput): void {
    const rig = this.rig;
    const S = this.sp.S;
    const t = this.time;
    const P = this.P;
    const tg = this.targets();
    for (const k of Object.keys(P) as (keyof Params)[]) P[k] = damp(P[k], tg[k], 4.5, dt);
    // ── Aktionen
    const A = this.act;
    const u = A ? Math.min(1, A.t / A.dur) : 0;
    let rearA = 0, strike = 0, fangA = 0, webA = 0, flinch = 0, dodge = 0, threat = 0;
    let deathCurl = -1;
    if (A) {
      switch (A.kind) {
        case 'attack':
        case 'attack2': {
          const big = A.kind === 'attack2' ? 1.3 : 1;
          rearA = bell(u, 0, 0.32, 0.55) * big;
          strike = u < 0.5 ? smooth01((u - 0.3) / 0.2) : 1 - smooth01((u - 0.5) / 0.5);
          strike *= big;
          fangA = bell(u, 0.15, 0.4, 0.52);
          break;
        }
        case 'web':
        case 'shoot':
        case 'cast':
          webA = smooth01(u / 0.4) * (1 - smooth01((u - 0.72) / 0.28));
          break;
        case 'hit':
          flinch = bell(u, 0, 0.12, 1);
          break;
        case 'dodge':
          dodge = bell(u, 0, 0.35, 1);
          break;
        case 'death':
          flinch = bell(u, 0, 0.1, 0.3);
          deathCurl = smooth01((u - 0.15) / 0.55);
          break;
        case 'roar':
          threat = smooth01(u / 0.25) * (1 - smooth01((u - 0.78) / 0.22));
          fangA = threat * 0.8;
          break;
      }
    }
    const curl = deathCurl >= 0 ? Math.max(P.curl, deathCurl) : P.curl;
    const low = deathCurl >= 0 ? Math.max(P.low, deathCurl) : P.low;
    const eyes = deathCurl >= 0 ? 1 - deathCurl * 0.85 : P.eyes;
    const rear = Math.min(1.4, P.rear + rearA + threat * 0.9 + webA * 0.5);

    // ── Gang
    const v = this.speed;
    const moving = Math.min(1, v / 0.25) * (1 - low);
    const duty = 0.58;
    let f = v / (0.55 * S * (1 + 0.5 * this.runB));
    f = Math.min(Math.max(f, 1.2), 7);
    const stride = (v * duty) / f;
    if (moving > 0.01) this.phase = (this.phase + f * dt) % 1;
    const ph = this.phase;
    // Abtasten mit einem Vorderbein im Leerlauf
    this.tapTimer -= dt;
    if (this.tapTimer <= 0) {
      this.tapTimer = 2.5 + ((this.seed * 17 + t) % 3);
      this.tap = 1;
    }
    this.tap = Math.max(0, this.tap - dt * 1.6);

    // ── Körper
    const tremble = P.tremble * (Math.sin(t * 43) * 0.5 + Math.sin(t * 31) * 0.5);
    const strug = P.struggle * Math.sin(t * 13);
    const breath = Math.sin(t * 1.8) * (1 - curl);
    const bodyDrop = low * (BODY_Y - 0.09) * S;
    const by = -bodyDrop + moving * Math.abs(Math.sin(ph * Math.PI * 4)) * 0.015 * S + rear * 0.05 * S + breath * 0.004 * S - flinch * 0.05 * S + tremble * 0.005 * S;
    const bz = strike * 0.24 * S - rearA * 0.06 * S - flinch * 0.05 * S;
    const bx = dodge * 0.3 * S * (this.seed % 1 < 0.5 ? 1 : -1) + strug * 0.03 * S;
    rig.off[BODY].set(bx, by, bz);
    rig.rot(BODY, -rear * 0.32 + strike * 0.16 + flinch * 0.12, Math.sin(t * 0.7) * 0.03 * (1 - moving) + strug * 0.06, tremble * 0.02);
    // Hinterleib: Atmen, beim Netz nach unten/vorn eingeschlagen
    rig.rot(ABD, rear * 0.28 + breath * 0.03 - webA * 1.75 + curl * 0.1, Math.sin(t * 0.9) * 0.04 * (1 - webA), 0);
    // Kieferklauen und Taster
    const fangOpen = 0.12 * this.combatW + fangA * 0.55 + Math.max(0, Math.sin(t * 2.3)) * 0.05;
    rig.rot(FANG_L, -fangA * 0.35 + strike * 0.2, 0, -fangOpen);
    rig.rot(FANG_R, -fangA * 0.35 + strike * 0.2, 0, fangOpen);
    const palp = Math.sin(t * 3.1 + this.seed * 9) * 0.15;
    rig.rot(PALP_L, -0.2 * rear + palp - threat * 0.6, 0, -0.1 * threat);
    rig.rot(PALP_R, -0.2 * rear - palp - threat * 0.6, 0, 0.1 * threat);
    rig.scale[EYES].setScalar(Math.max(0.05, eyes));

    // ── Beine
    for (let i = 0; i < 8; i++) {
      const front = i % 4 === 0;
      const second = i % 4 === 1;
      const left = i < 4;
      const rest = rig.rest[legBone(i, 3)];
      _t.copy(rest);
      // Gangphase
      const u2 = (ph + GAIT_OFF[i]) % 1;
      if (moving > 0.01) {
        if (u2 < duty) _t.z += (stride / 2 - (stride * u2) / duty) * moving;
        else {
          const tt = (u2 - duty) / (1 - duty);
          _t.z += (-stride / 2 + stride * smooth01(tt)) * moving;
          _t.y += Math.sin(Math.PI * tt) * 0.12 * S * moving;
        }
      }
      // radial: Richtung vom Körper zum Fuß
      _a.set(rest.x, 0, rest.z - BODY_C.z * S).normalize();
      // Drohen / Aufbäumen: Vorderbeine hoch
      const lift = front ? rear * 0.45 + threat * 0.35 : second ? rear * 0.12 + threat * 0.15 : 0;
      if (lift > 0) {
        _t.y += lift * 0.75 * S + (front ? Math.sin(t * 5 + i) * 0.06 * S * (this.combatW + threat) : 0);
        _t.addScaledVector(_a, -lift * 0.25 * S);
        _t.z += lift * 0.1 * S;
      }
      if (front && left && this.tap > 0 && moving < 0.1) _t.y += Math.sin(this.tap * Math.PI) * 0.12 * S * (1 - this.combatW);
      // Netz: Beine weit, Körper tief vorn
      _t.addScaledVector(_a, webA * 0.08 * S);
      // Biss: Füße bleiben, Körper schießt vor
      if (strike > 0 && front) _t.z += strike * 0.12 * S;
      // Ausweichen
      _t.x += dodge * 0.22 * S * (this.seed % 1 < 0.5 ? 1 : -1);
      _t.y += dodge * Math.max(0, Math.sin(u * Math.PI * 3)) * 0.06 * S;
      // Zappeln
      _t.y += Math.max(0, Math.sin(t * 14 + i * 1.9)) * 0.1 * S * P.struggle;
      // Breitgelegt (liegend)
      if (P.splay > 0.001) _t.addScaledVector(_a, P.splay * 0.15 * S);
      // Einrollen (Tod/Schlaf): Fuß zum Körper und unter ihn
      if (curl > 0.001) {
        const bodyP = _pole.set(0, (BODY_Y - 0.33) * S, BODY_C.z * S);
        _t.lerp(bodyP.addScaledVector(_a, 0.28 * S), curl * 0.85);
        _t.y = Math.max(_t.y, 0.02 * S);
      }
      _t.y += tremble * 0.006 * S;
      this.solveLeg(i, _t, curl);
    }

    // Tote Spinne: leicht seitlich gekippt
    if (low > 0.001 && (this.dead || deathCurl >= 0)) rig.rot(ROOT, 0, 0, 0.12 * low * (this.seed % 1 < 0.5 ? 1 : -1));
  }

  private solveLeg(i: number, foot: THREE.Vector3, curl: number): void {
    const rig = this.rig;
    const b0 = legBone(i, 0), b1 = legBone(i, 1), b2 = legBone(i, 2), b3 = legBone(i, 3);
    // Fußgelenk über dem Fuß (Tarsus zeigt nach außen/unten); beim Einrollen nach innen
    const tars = _tars.copy(rig.rest[b3]).sub(rig.rest[b2]);
    const len = tars.length();
    _a.set(tars.x, 0, tars.z).normalize();
    const dir = _dir.set(_a.x * (0.45 - curl * 0.9), -0.9 + curl * 0.6, _a.z * (0.45 - curl * 0.9)).normalize();
    const ankle = _ankle.copy(foot).addScaledVector(dir, -len);
    _pole.set(_a.x * 0.35, 1, _a.z * 0.35);
    rig.ik2(b0, b1, b2, ankle, _pole);
    _q.setFromUnitVectors(this.restDirs[b3], dir);
    rig.setWorldRot(b2, _q);
  }
}
