import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import { drift } from './units';
import { RIGS } from './godrig';

/** A body walked straight at `speed` tiles a second for 2 s, then halted: how far it trails, and how far it sails past. */
function run(w: number, most: number, zeta: number, speed = 3.36) {
  const v = { root: new Object3D(), model: new Object3D() } as unknown as Parameters<typeof drift>[0];
  const dt = 1 / 60;
  let trail = 0;
  let past = 0;
  for (let i = 0; i < 240; i++) {
    if (i < 120) v.root.position.x += speed * dt;
    drift(v, w, dt, most, zeta);
    const o = v.model.position.x;
    if (i < 120) trail = Math.max(trail, -o);
    else past = Math.max(past, o);
  }
  return { trail, past, end: Math.abs(v.model.position.x) };
}

describe('drift (render only: a body trailing its place)', () => {
  it('the Esprit (05/12): trails a little, sails a little past where it stops, then settles', () => {
    const s = RIGS.esprit;
    const { trail, past, end } = run(s.inertia!, s.lag!, s.bounce!);
    expect(trail).toBeGreaterThan(0.05);
    expect(trail).toBeLessThanOrEqual(s.lag!); // close to its place: its selection and clicks stay right
    expect(past).toBeGreaterThan(0.03);
    expect(past).toBeLessThan(0.15);
    expect(end).toBeLessThan(0.01);
  });

  it('critically damped by default: no overshoot to speak of', () => {
    expect(run(6, 0.6, 1).past).toBeLessThan(0.03);
  });
});
