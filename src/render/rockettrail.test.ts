import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { RocketTrails, TRAIL_LIFE } from './rockettrail';

describe('the Z rockets\' trails (604)', () => {
  const [a, b] = [new Vector3(0, 1, 0), new Vector3(4, 0, 0)];
  it('shows while its smoke lasts, then is gone and starts over from its first slot', () => {
    const t = new RocketTrails();
    for (let i = 0; i < 2; i++) t.launch(a, b, 1, 0.4, i * 0.12);
    t.step(0.5);
    expect(t.mesh.visible).toBe(true);
    expect(t.mesh.geometry.instanceCount).toBe(2);
    t.step(TRAIL_LIFE + 0.1);
    expect(t.mesh.visible).toBe(false);
    t.launch(a, b, 1, 0.4, 0);
    expect(t.mesh.geometry.instanceCount).toBe(1);
  });
  it('has one to draw before any rocket, for the loading to ready it', () => {
    const t = new RocketTrails();
    expect(t.mesh.visible).toBe(false);
    expect(t.mesh.geometry.instanceCount).toBe(1);
  });
  it('takes over the oldest trail past its limit, never growing', () => {
    const t = new RocketTrails();
    for (let i = 0; i < 600; i++) t.launch(a, b, 1, 0.4, 0);
    expect(t.mesh.geometry.instanceCount).toBe(256);
  });
});
