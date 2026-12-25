import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LightPool } from '../src/engine/graphics';
import type { LightAnchor } from '../src/engine/types';

const anchor = (x: number): LightAnchor => ({ pos: new THREE.Vector3(x, 2, 0), color: 0xffaa66, intensity: 1, distance: 6 }) as LightAnchor;

describe('Gesichtslicht im Gespräch (Platz im Punktlicht-Pool)', () => {
  it('belegt den letzten aktiven Platz, die Zahl der Lichter im Shader bleibt gleich', () => {
    const scene = new THREE.Scene();
    const pool = new LightPool(scene, 4);
    pool.setMax(3);
    const visible = () => scene.children.filter((o) => (o as THREE.PointLight).isPointLight && o.visible).length;
    const before = visible();
    const anchors = [anchor(1), anchor(2), anchor(3), anchor(4)];
    pool.update(0.016, 0, new THREE.Vector3(), anchors, () => 1);
    const lights = scene.children.filter((o) => (o as THREE.PointLight).isPointLight) as THREE.PointLight[];
    expect(lights.slice(0, 3).every((l) => l.intensity > 0)).toBe(true);

    const key = new THREE.Vector3(0.5, 1.9, 1);
    pool.setKey(key, 1.6);
    pool.update(0.016, 0, new THREE.Vector3(), anchors, () => 1);
    expect(visible()).toBe(before);
    expect(lights[2].position.distanceTo(key)).toBeLessThan(1e-6);
    expect(lights[2].intensity).toBeCloseTo(1.6);
    // die beiden nächsten Ankerlichter bleiben
    expect(lights[0].intensity).toBeGreaterThan(0);
    expect(lights[1].intensity).toBeGreaterThan(0);

    // aus: der Platz gehört wieder einem Anker
    pool.setKey(key, 0);
    pool.update(0.4, 0, new THREE.Vector3(), anchors, () => 1);
    expect(lights[2].position.distanceTo(key)).toBeGreaterThan(0.1);
    expect(visible()).toBe(before);
  });
});
