import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shaftGeo } from '../src/engine/builders/furniture';
import { groundData, groundDetailData, plazaData } from '../src/engine/builders/groundData';
import { DETAIL_KINDS, DETAIL_OF, detailData, writeSurface } from '../src/engine/builders/surfaceData';
import { DialogDirector } from '../src/engine/dialogCamera';
import { bevelFor, boxShape } from '../src/engine/builders/kit_shapes';
import { plainForm } from '../src/engine/builders/plainform';
import { envJump, envKey } from '../src/engine/envLight';
import { plazaLift } from '../src/engine/nature/ground_decals';
import { fillGround, groundDetailReady, groundTex, setGroundQuality } from '../src/engine/nature/groundTex';
import { AO_FRAG } from '../src/engine/post/ao';
import { lightFxMissed } from '../src/engine/lightFx';
import { inScene } from '../src/engine/post/late';
import { jitterAt } from '../src/engine/post/ultra';
import { higherQuality, lowerQuality, qualityProfile, qualityRank } from '../src/engine/quality';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/settings';

describe('Licht-Bausteine (3.4)', () => {
  it('finden in der ausgelieferten Fassung von three.js jede Stelle', () => {
    expect(lightFxMissed).toEqual([]);
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain('rbSunShadow()');
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('float rbSunShadow()');
    // das Grundlicht kommt weiter aus dem Himmelslicht
    expect(THREE.ShaderChunk.lights_fragment_maps).not.toContain('iblIrradiance += getIBLIrradiance');
  });

  it('nehmen die Umgebung nur bei merklich anderem Licht neu auf', () => {
    const k = envKey(0.5, 3, 1.25, 0.75, 0.5);
    expect(envKey(0.505, 3.03, 1.27, 0.76, 0.51)).toBe(k);
    expect(envKey(0.6, 3, 1.25, 0.75, 0.5)).not.toBe(k);
    expect(envKey(0.5, 2, 1.25, 0.75, 0.5)).not.toBe(k);
  });
});

describe('Stufe „Ultra“', () => {
  const only = ['nearShadowSize', 'nearShadowExtent', 'giSamples', 'shaftSteps'] as const;

  it('trägt die neuen Lichtdurchgänge allein – Hoch, Mittel und Niedrig zahlen nichts dafür', () => {
    for (const f of only) expect(qualityProfile('ultra')[f]).toBeGreaterThan(0);
    expect(qualityProfile('ultra').taa).toBe(true);
    for (const q of ['high', 'medium', 'low'] as const) {
      for (const f of only) expect(qualityProfile(q)[f]).toBe(0);
      expect(qualityProfile(q).taa).toBe(false);
    }
    for (const q of ['medium', 'low'] as const) expect(qualityProfile(q).environment || qualityProfile(q).surfaceDetail).toBe(false);
  });

  it('steht über Hoch und stuft sich auf Hoch herab', () => {
    expect((['low', 'medium', 'high', 'ultra'] as const).map(qualityRank)).toEqual([0, 1, 2, 3]);
    expect(lowerQuality('ultra')).toBe('high');
    // die Automatik hebt nie von selbst auf „Ultra“ an – diese Stufe wählt nur der Spieler
    expect(higherQuality('medium')).toBe('high');
    expect(higherQuality('high')).toBe('high');
  });

  it('bleibt als Einstellung erhalten; Unbekanntes fällt auf den Grundwert', () => {
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, quality: 'ultra' }).quality).toBe('ultra');
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, quality: 'extrem' as never }).quality).toBe(DEFAULT_SETTINGS.quality);
  });

  it('versetzt das Bild im Mittel nicht', () => {
    let x = 0, y = 0;
    for (let i = 0; i < 8; i++) {
      const [a, b] = jitterAt(i);
      expect(Math.max(Math.abs(a), Math.abs(b))).toBeLessThanOrEqual(0.5);
      x += a / 8;
      y += b / 8;
    }
    expect(Math.abs(x)).toBeLessThan(0.07);
    expect(Math.abs(y)).toBeLessThan(0.07);
    expect(jitterAt(8)).toEqual(jitterAt(0));
  });

  it('zeichnet Regen und Funken nur, solange sie sichtbar in der Szene hängen', () => {
    const scene = new THREE.Scene(), g = new THREE.Group(), o = new THREE.Object3D();
    g.add(o);
    expect(inScene(o, scene)).toBe(false);
    scene.add(g);
    expect(inScene(o, scene)).toBe(true);
    g.visible = false;
    expect(inScene(o, scene)).toBe(false);
  });
});

describe('Oberflächenkarten', () => {
  it('schreiben Neigung, Höhe und Rauheit und schließen an den Rändern an', () => {
    const S = 16, out = new Uint8Array(S * S * 4);
    writeSurface(out, 0, S, () => 0.5, 5, () => 0.5);
    expect([...out.slice(0, 4)]).toEqual([128, 128, 128, 128]);
    // Welle entlang u: Neigung nur in u, links und rechts gleich
    writeSurface(out, 0, S, (i) => 0.5 + 0.4 * Math.sin(((i % S) / S) * Math.PI * 2), 5, (_i, h) => h);
    const at = (x: number, y: number, k: number) => out[(y * S + x) * 4 + k];
    expect(at(0, 3, 0)).toBeGreaterThan(150);
    expect(at(S / 2, 3, 0)).toBeLessThan(106);
    expect(at(5, 3, 1)).toBe(128);
    expect(at(4, 3, 3)).toBe(at(4, 3, 2));
  });

  it('haben für jede Stoffart eine eigene Feinstruktur, die im Mittel nichts aufhellt', () => {
    const S = 128, d = detailData(S), n = S * S;
    DETAIL_KINDS.forEach((name, k) => {
      let m = 0, v = 0;
      for (let i = 0; i < n; i++) m += d[(k * n + i) * 4 + 2] / n;
      for (let i = 0; i < n; i++) v += (d[(k * n + i) * 4 + 2] - m) ** 2 / n;
      expect(Math.abs(m - 127.5), name).toBeLessThan(6);
      if (k) expect(Math.sqrt(v), name).toBeGreaterThan(8);
      else expect(v, name).toBeLessThan(1e-6);
    });
    for (const [name, row] of Object.entries(DETAIL_OF)) {
      expect(DETAIL_KINDS[row[0]], name).toBeDefined();
      // Holz, Putz und Stoff glänzen nie wie lackiert
      expect(row[3], name).toBeGreaterThanOrEqual(-0.15);
    }
  });
});

describe('Pflaster und Boden', () => {
  it('besteht aus Steinen mit Fugen und schließt nahtlos an', () => {
    const S = 256, { map } = plazaData(S), h = (x: number, y: number) => map[(y * S + x) * 4 + 3];
    let low = 0, high = 0, seam = 0, inner = 0;
    for (let i = 0; i < S * S; i++) {
      if (map[i * 4 + 3] < 70) low++;
      if (map[i * 4 + 3] > 150) high++;
    }
    for (let y = 0; y < S; y++) {
      seam += Math.abs(h(0, y) - h(S - 1, y));
      inner += Math.abs(h(100, y) - h(101, y));
    }
    expect(high / (S * S)).toBeGreaterThan(0.4);
    expect(low / (S * S)).toBeGreaterThan(0.05);
    expect(seam).toBeLessThan(inner * 2.5 + S);
  });

  it('entsteht bei jedem Start gleich', () => {
    expect(plazaData(64).map).toEqual(plazaData(64).map);
    expect(groundDetailData(64).data).toEqual(groundDetailData(64).data);
  });
});

describe('Lichtbahnen am Altarfenster', () => {
  it('haben ohne Unterseite weder untere noch schräge Fläche', () => {
    const dir = new THREE.Vector3(0, -0.6, 0.8), tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
    expect(tris(shaftGeo(1, 2, dir, 4)) - tris(shaftGeo(1, 2, dir, 4, false))).toBe(4);
  });
});

describe('Porträtlicht im Gespräch', () => {
  const scene = (): { d: DialogDirector; cam: THREE.PerspectiveCamera; head: THREE.Vector3 } => {
    const d = new DialogDirector(), cam = new THREE.PerspectiveCamera(), head = new THREE.Vector3(0, 1.6, 0);
    const p = d as unknown as { npc: object; player: object; camera: object; headN: THREE.Vector3; headP: THREE.Vector3 };
    Object.assign(p, { npc: {}, player: {}, camera: { active: true } });
    p.headN.copy(head);
    p.headP.set(0.4, 1.6, 2.2);
    cam.position.set(0, 1.6, 2.4);
    cam.lookAt(head);
    cam.updateMatrixWorld(true);
    return { d, cam, head };
  };

  it('kommt auf „Ultra“ von der helleren Seite und von oben, sonst von der Kamera her', () => {
    for (const side of [1, -1] as const) {
      const { d, cam, head } = scene(), out = new THREE.Vector3();
      let sx = 0;
      expect(d.keyLight(1, cam, out, (_h, x) => ((sx = x), side))).toBe(1);
      const v = out.clone().sub(head);
      // „+1“ heißt: in die abgefragte Richtung (sx, sz)
      expect(Math.sign(v.x)).toBe(side * Math.sign(sx));
      expect(Math.abs(v.x)).toBeCloseTo(v.z, 5);
      expect(v.y).toBeGreaterThan(0.4);
    }
    const { d, cam, head } = scene(), out = new THREE.Vector3();
    d.keyLight(1, cam, out);
    expect(Math.abs(out.x - head.x)).toBeLessThan(out.z - head.z);
  });

  it('wechselt die Seite nicht, solange dieselbe Figur im Bild ist', () => {
    const { d, cam } = scene(), out = new THREE.Vector3();
    d.keyLight(1, cam, out, () => 1);
    const x = out.x;
    for (let i = 0; i < 30; i++) d.keyLight(0.05, cam, out, () => -1);
    expect(out.x).toBeCloseTo(x, 5);
  });
});

describe('Einfache Formen auf „Niedrig“', () => {
  it('ein gefaster Balken behält als Quader seine volle Länge (kein Spalt am Stoß zweier Hölzer)', () => {
    for (const [w, h, d] of [[1.5, 0.14, 0.075], [0.18, 2.4, 0.075], [0.3, 0.12, 0.9]] as const) {
      const full = boxShape(w, h, d, bevelFor(w, h, d), { seed: 0.4, grain: 1.2 }), { near } = plainForm(full);
      expect(near).not.toBeNull();
      full.computeBoundingBox();
      near!.computeBoundingBox();
      expect(near!.boundingBox!.min.distanceTo(full.boundingBox!.min)).toBeLessThan(1e-6);
      expect(near!.boundingBox!.max.distanceTo(full.boundingBox!.max)).toBeLessThan(1e-6);
      // jede Ecke des Quaders sitzt, nicht nur der umgebende Rahmen
      const P = near!.getAttribute('position');
      for (let i = 0; i < P.count; i++) {
        expect(Math.abs(P.getX(i))).toBeCloseTo(w / 2, 5);
        expect(Math.abs(P.getY(i))).toBeCloseTo(h / 2, 5);
        expect(Math.abs(P.getZ(i))).toBeCloseTo(d / 2, 5);
      }
    }
  });
});

describe('Zeitsprung und Stufenwechsel', () => {
  it('die Umgebung wartet bei ziehender Sonne, bei einem Zeitsprung nicht', () => {
    const k = envKey(0.5, 3, 1.25, 0.75, 0.5);
    expect(envJump(k, k)).toBe(false);
    expect(envJump(k, envKey(0.54, 3, 1.25, 0.75, 0.5))).toBe(false);
    expect(envJump(k, envKey(-0.4, 1.4, 0.2, 0.2, 0.5))).toBe(true);
  });

  it('der Boden passt in beide Richtungen zur Stufe: volle Fassung und Nahstruktur nur ab „Hoch“', () => {
    setGroundQuality(false, 4);
    fillGround(groundData(0.5));
    expect([groundTex.plazaMap.image.width, groundDetailReady()]).toEqual([512, false]);
    setGroundQuality(true, 16);
    expect([groundTex.plazaMap.image.width, groundDetailReady(), groundTex.plazaMap.anisotropy]).toEqual([1024, true, 16]);
    setGroundQuality(false, 4);
    expect([groundTex.plazaMap.image.width, groundDetailReady(), groundTex.plazaMap.anisotropy]).toEqual([512, false, 4]);
  });

  it('Halme am Pflasterrand stehen auf den Steinen, abseits davon auf dem Boden', () => {
    const P = [{ pos: [0, 0] as [number, number], radius: 10 }];
    expect(plazaLift(P, 9, 0)).toBeGreaterThanOrEqual(0.045);
    expect(plazaLift(P, 11.4, 0)).toBe(0);
    expect(plazaLift(P, 30, 0)).toBe(0);
  });
});

describe('Umgebungsverdeckung auf „Hoch“', () => {
  it('jedes 4 × 4-Fenster enthält alle 16 Drehungen genau einmal – sonst bleibt nach dem Glätten ein Kreuzmuster', () => {
    const m = /float\((\(\(xy & 1\).*?)\) \* 0\.39269908/.exec(AO_FRAG);
    expect(m).not.toBeNull();
    const at = new Function('x', 'y', `const q4 = { x: x & 3, y: y & 3 }, xy = q4.x ^ q4.y; return ${m![1]};`) as (x: number, y: number) => number;
    for (const [ox, oy] of [[0, 0], [1, 0], [2, 3], [5, 6]]) {
      const seen = new Set<number>();
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) seen.add(at(ox + i, oy + j));
      expect(seen.size).toBe(16);
    }
  });
});
