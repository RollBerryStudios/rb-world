import * as THREE from 'three';
import { skinShape, type SkinData } from '../animals/implicit';
import { tuft } from '../monsters/geom';
import { LimbSet, addSkin } from '../monsters/sculpt';
import { SURF, hash3, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type MeshBuilder, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';

/**
 * Nackter Fuß (Version 3.1): Ferse, Knöchel, Spann, Ballen und Zehen aus einem Guss (sculpt.ts). Bis 3.0.0 war er ein
 * Schlauch mit Kügelchen an der Spitze – und die große Zehe saß außen.
 * Fußraum: Ursprung Boden unter dem Knöchel, +X = Außenseite, +Z = vorn (linker Fuß; der rechte ist gespiegelt).
 */

export interface FootStyle {
  /** Zehen (große zuerst): 5 bei Menschenartigen, 4 bei Goblins */
  toes: number;
  /** Spreizung (0 … 1) und Zehenlänge */
  splay: number;
  long: number;
  /** Krallen statt Nägel */
  claws: boolean;
  /** Haarbüschel auf dem Spann */
  hair: boolean;
  /** knotige Gelenke, unruhige Haut */
  gnarl: number;
}

export const FOOT_HUMAN: FootStyle = { toes: 5, splay: 0.1, long: 1, claws: false, hair: false, gnarl: 0 };
export const FOOT_HALFLING: FootStyle = { ...FOOT_HUMAN, splay: 0.35, hair: true };
export const FOOT_GOBLIN: FootStyle = { toes: 4, splay: 0.85, long: 1.35, claws: true, hair: false, gnarl: 1 };

interface Toe {
  x: number;
  r: number;
  z0: number;
  z1: number;
  x1: number;
}

function toesOf(bs: BodySpec, st: FootStyle): Toe[] {
  const fl = bs.footLen, fw = bs.footW;
  const out: Toe[] = [];
  for (let q = 0; q < st.toes; q++) {
    const u = q / (st.toes - 1); // 0 große Zehe … 1 kleine
    const x = lerp(-0.31, 0.37, Math.pow(u, 0.86)) * fw;
    const r = (q === 0 ? 0.132 : lerp(0.114, 0.094, u)) * fw * (st.toes < 5 ? 1.22 : 1);
    const tip = (0.745 - 0.035 * u - 0.135 * u * u) * fl;
    const len = (q === 0 ? 0.2 : lerp(0.19, 0.13, u)) * fl * st.long;
    out.push({ x, r, z0: tip - len, z1: tip + (st.long - 1) * 0.06 * fl, x1: x + (u - 0.3) * st.splay * 0.42 * fw });
  }
  return out;
}

const cache = new Map<string, SkinData>();

function footSkin(bs: BodySpec, st: FootStyle, fine: boolean): SkinData {
  const fl = bs.footLen, fw = bs.footW, s = bs.s;
  const key = [fl, fw, s, bs.ankleY, bs.rAnkle, st.toes, st.splay, st.long, st.gnarl, fine ? 2 : 1].map((q) => q.toFixed(4)).join('|');
  let d = cache.get(key);
  if (d) return d;
  const L = new LimbSet(1);
  const h = Math.max(bs.ankleY + 0.015 * s, 0.075 * s);
  const ra = Math.max(bs.rAnkle * 1.02, 0.27 * fw);
  const F = B.L_FOOT;
  const rh = 0.36 * fw;
  // Knöchel und Ferse
  L.chain([[0, h + 0.02 * s, -0.015 * fl, ra * 0.94], [0, h * 0.62, -0.03 * fl, ra]], F, 'foot', { k: 0.1 * fw });
  L.chain([[0, rh * 0.95, -0.245 * fl + rh, rh], [0.01 * fw, rh * 0.8, 0.02 * fl, rh * 0.95]], F, 'foot', { k: 0.3 * fw });
  L.pair([[0.32 * fw, h * 0.74, -0.02 * fl, 0.12 * fw]], F, F, 'foot', { k: 0.14 * fw });
  // Spann fällt vom Schienbein zum Ballen ab
  L.chain([[0, h * 0.62, 0.035 * fl, ra * 0.84], [-0.05 * fw, 0.36 * fw, 0.24 * fl, 0.31 * fw], [-0.05 * fw, 0.23 * fw, 0.42 * fl, 0.25 * fw]], F, 'foot', { sx: 1.15, k: 0.26 * fw });
  // Ballen innen und außen, Fußaußenkante
  L.chain([[-0.21 * fw, 0.2 * fw, 0.45 * fl, 0.215 * fw]], F, 'foot', { k: 0.2 * fw });
  L.chain([[0.17 * fw, 0.155 * fw, 0.1 * fl, 0.17 * fw], [0.25 * fw, 0.165 * fw, 0.38 * fl, 0.175 * fw]], F, 'foot', { k: 0.22 * fw });
  L.chain([[0.03 * fw, 0.18 * fw, 0.44 * fl, 0.19 * fw]], F, 'foot', { sx: 1.2, k: 0.2 * fw });
  for (const t of toesOf(bs, st)) {
    const zm = lerp(t.z0, t.z1, 0.55);
    const hump = 1 + 0.35 * st.gnarl;
    L.chain([[t.x * 0.9, t.r * 1.35, t.z0 - 0.05 * fl, t.r * 0.95], [lerp(t.x, t.x1, 0.5), t.r * 1.3 * hump, zm, t.r * (0.94 + 0.12 * st.gnarl)], [t.x1, t.r * 0.93, t.z1 - t.r * 0.95, t.r * 0.98]], F, 'toe', { k: 0.055 * fw });
  }
  d = skinShape(
    L.shape({
      floor: 0.0012,
      relief: st.gnarl
        ? (x, y, z) => 0.0011 * st.gnarl * Math.sin((x * 310) / s * 0.5) * Math.sin((z * 260) / s * 0.5 + 1) * Math.sin((y * 330) / s * 0.5)
        : undefined,
    }),
    (fine ? (st.claws ? 0.145 : 0.125) : 0.27) * fw,
    0.1 * fw,
  );
  cache.set(key, d);
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  return d;
}

export function buildBareFeet(mb: MeshBuilder, bs: BodySpec, st: FootStyle, o: { group: number; tile: number; surface: number }): void {
  const fine = mb.detail === 2;
  const d = footSkin(bs, st, fine);
  const { footLen: fl, footW: fw, s } = bs;
  const warm = st.claws ? mix(bs.skin, rgb('#7a5a34'), 0.4) : mix(bs.skin, rgb('#c4705c'), 0.2);
  const sole = mix(scaleRGB(bs.skin, 0.72), rgb('#4a3826'), 0.4);
  const h = Math.max(bs.ankleY + 0.015 * s, 0.075 * s);
  const toes = toesOf(bs, st);
  const prev = mb.surface;
  for (const side of [1, -1]) {
    const FT = side > 0 ? B.L_FOOT : B.R_FOOT, SN = side > 0 ? B.L_SHIN : B.R_SHIN;
    // etwas angehoben: beim Stehen sinkt das Fußgelenk um einige Millimeter ein, die flachen Zehen verschwänden im Boden
    const O = v3(side * bs.hipX, 0.005 * s, -0.004 * s);
    const sk = skin1(FT);
    // leichte Auswärtsdrehung der Fußspitze
    const lean = 0.06;
    addSkin(mb, d, {
      group: o.group,
      surface: () => o.surface,
      place: { o: O, mirror: side < 0 },
      skin: (p) => (p.y > h ? skin2(FT, SN, smoothstep(h, h + 0.03 * s, p.y) * 0.8) : sk),
      uv: (p) => [(p.x + p.y) / (o.tile || 0.05), p.z / (o.tile || 0.05)],
      color: (p, out: RGB) => {
        const toe = p.mats.get('toe') ?? 0;
        let c = mix(bs.skin, warm, 0.55 * toe + 0.35 * Math.exp(-Math.pow((p.z + 0.2 * fl) / (0.06 * fl), 2)));
        c = mix(c, sole, smoothstep(0.16 * fw, 0.02 * fw, p.y) * 0.85);
        // Flaum unter den Haarbüscheln; in der mittleren Stufe steht er allein für das Haar
        if (st.hair && p.ny > 0.2) c = mix(c, bs.hair, (fine ? 0.22 : 0.5) * smoothstep(0.2, 0.7, p.ny) * smoothstep(0.02 * fl, 0.12 * fl, p.z) * smoothstep(0.62 * fl, 0.45 * fl, p.z) * smoothstep(0.36 * fw, 0.18 * fw, Math.abs(p.x)));
        // Zehenzwischenräume und Kontaktschatten
        if (toe > 0.3 && Math.abs(p.nx) > 0.6) c = scaleRGB(c, 1 - 0.35 * (Math.abs(p.nx) - 0.6) * 2.5);
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
        p.x += lean * p.z; // Ecke mitdrehen (addSkin übernimmt den Punkt erst danach)
      },
    });
    const at = (x: number, y: number, z: number): THREE.Vector3 => v3(O.x + side * (x + lean * z), O.y + y, O.z + z);
    for (const t of toes) {
      if (st.claws) {
        mb.surface = SURF.horn;
        const r = t.r * 0.62;
        mb.sweep([at(t.x1, t.r * 1.25, t.z1 - t.r * 0.9), at(t.x1 * 1.02, t.r * 1.2, t.z1 + t.r * 0.35), at(t.x1 * 1.04, t.r * 0.35, t.z1 + t.r * 1.25)], [[r, r * 0.8], [r * 0.8, r * 0.66], [r * 0.08, r * 0.08]], fine ? 7 : 4, { cols: [rgb('#6b5a3a'), rgb('#3a2e20'), rgb('#1c1611')], skin: sk, capStart: true, up: v3(1, 0, 0) });
      } else if (fine) {
        mb.surface = SURF.horn;
        mb.ellipsoid(at(t.x1, t.r * 1.62, t.z1 - t.r * 0.72), t.r * 0.56, t.r * 0.16, t.r * 0.52, 4, 8, { color: mix(bs.skin, rgb('#f0d4cc'), 0.4), skin: sk }, new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.34));
      }
    }
    if (st.hair && fine) {
      // krauses Haar auf dem Spann und den Zehenrücken, auf der Haut verwurzelt
      const ok: number[] = [];
      for (let i = 0; i < d.pos.length / 3; i++) {
        const x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2];
        if (d.nor[i * 3 + 1] > 0.4 && y < h * 0.95 && z > 0.05 * fl && z < 0.62 * fl && Math.abs(x + 0.02 * fw) < (0.3 - 0.1 * (z / fl)) * fw) ok.push(i);
      }
      const n = Math.min(ok.length, 120);
      for (let q = 0; q < n; q++) {
        const i = ok[Math.floor(((q + 0.5) / n) * ok.length)];
        const N = v3(side * d.nor[i * 3], d.nor[i * 3 + 1], d.nor[i * 3 + 2]);
        const u = hash3(q, 3, 7), w = hash3(q, 11, 5);
        const dir = v3((u - 0.5) * 1.3, -0.25, 0.75);
        dir.addScaledVector(N, -dir.dot(N)).normalize();
        const c = scaleRGB(bs.hair, 0.75 + 0.4 * w);
        tuft(mb, at(d.pos[i * 3], d.pos[i * 3 + 1] - 0.0006, d.pos[i * 3 + 2]), dir, N, (0.15 + 0.13 * w) * fw, 0.045 * fw, { base: scaleRGB(c, 0.7), tip: c, skin: sk, lift: 0.4 + 0.4 * u, surface: SURF.hair, uvTile: 0.02 });
      }
    }
  }
  mb.surface = prev;
}
