import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BuildingDef } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { Box3, DataTexture, type Mesh, OrthographicCamera, Scene, type ShaderMaterial, Vector3 } from 'three';
import { keepReach } from './creepmat';
import { creep } from './creepzones';
import { creepOnView, inView, networkKey, PowerNet } from './power';

describe('the network drawn anew', () => {
  it('when a Pod, fed, turns into a Pod supérieur, a node, under the same id (Adrien 21/12, Q48)', () => {
    const [intelligence, pod, tower] = [{ id: 1 }, { id: 7 }, { id: 9 }];
    expect(networkKey([intelligence, pod], [tower])).not.toBe(networkKey([intelligence], [pod, tower]));
    expect(networkKey([intelligence], [pod, tower])).toBe(networkKey([intelligence], [pod, tower]));
  });

  it('when a real Pod, a node by its own small creep, becomes a Pod supérieur (Adrien 22/12, backlog 526)', () => {
    const w = createMatch(['z', 'humains']);
    const pod = w.spawn('pod', 0, 40 * FP, 40 * FP);
    const key = () => networkKey(w.powerNetwork(0), []);
    expect(w.powerNetwork(0)).toContain(pod);
    const before = key();
    w.morph(pod, 'podsup');
    expect(key()).not.toBe(before);
  });
});

describe("an enemy's creep on ground in sight (backlog 554)", () => {
  it('is drawn once a tile of it is in sight, its source seen or not; never for ground out of sight', () => {
    const w = createMatch(['humains', 'z']);
    const pod = w.spawn('podsup', 1, 60 * FP, 60 * FP);
    const r = (pod.def as BuildingDef).power!;
    const visible = (x: number, y: number) => w.vision[0].visible(x, y);
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); }; // vision: every 4 ticks
    look();
    expect([w.sees(0, pod), creepOnView(pod, visible)]).toEqual([false, false]);
    expect(creepOnView(pod, (x, y) => x === Math.floor(60 + r) + 1 && y === 60)).toBe(false); // the tile past its edge
    // A scout beside it: the edge comes in sight, the Pod does not.
    let met = false;
    for (let d = 14; d > 0 && !met; d -= 0.5) {
      const s = w.spawn('serf', 0, Math.round((60 + r + d) * FP), 60 * FP);
      look();
      met = creepOnView(pod, visible);
      if (met) expect(w.sees(0, pod)).toBe(false);
      w.remove(s);
    }
    expect(met).toBe(true);
  });
});

describe("an Obelisk's materialising beams shown while it is on view or near (point 581)", () => {
  // The game's camera: orthographic, 6 tiles high, looking down from (+x, +z) at 45 degrees round.
  const camera = new OrthographicCamera((-3 * 16) / 9, (3 * 16) / 9, 3, -3, 0.1, 1000);
  camera.position.set(55.4, 59, 55.4);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  // An Obelisk's body (4 tiles wide, its beams leaving at 6.6), d tiles up the screen from the view's centre.
  const body = (d: number) => new Box3(new Vector3(-d - 2, 0, -d - 2), new Vector3(-d + 2, 6.6, -d + 2));
  const ndcY = (p: Vector3) => p.clone().project(camera).y;
  let gone = 0;
  while (inView(camera, body(gone), 0)) gone += 0.25;

  it('keeps them while only its foot shows at the top, its tip well past the edge', () => {
    const d = gone - 0.5;
    expect(ndcY(new Vector3(-d + 2, 0, -d + 2))).toBeLessThan(1); // its nearest foot corner on the screen
    expect(ndcY(new Vector3(-d, 6.6, -d))).toBeGreaterThan(1.5); // its tip far above it
    expect(inView(camera, body(d), 0.25)).toBe(true);
  });

  it('keeps them just past the edge, and hides them far off', () => {
    expect(inView(camera, body(gone + 0.5), 0.25)).toBe(true);
    expect(inView(camera, body(gone + 4), 0.25)).toBe(false);
  });
});

describe("the shaft from the sky on an Obélisque called down (Adrien, mail 27/12, backlog 685)", () => {
  // No page here: a canvas that takes any drawing and keeps nothing.
  const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
  beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
  afterAll(() => void vi.unstubAllGlobals());

  /** How many shafts and pools of light are drawn for `player` (none: a spectator), the site in its sight. */
  const drawn = (player?: number) => {
    const w = createMatch(['isdaris', 'isdaris', 'humains'], [0, 0, 1]);
    const site = w.site('obelisque', 0, 40, 40);
    if (player === 2) w.spawn('serf', 2, 45 * FP, 42 * FP);
    for (let i = 0; i < 4; i++) w.step([]); // vision: every 4 ticks
    const sees = (e: Entity) => player === undefined || w.sees(player, e);
    expect([sees(site), site.buildLeft > 0]).toEqual([true, true]);
    const scene = new Scene();
    const net = new PowerNet(scene, w.map, new DataTexture(new Uint8Array(4), 1, 1), false);
    net.update(w, sees, () => true, false, (o) => player !== undefined && w.hostile(o, player));
    let n = 0;
    scene.traverse((o) => void ((o as Mesh).isMesh && 'uT' in (((o as Mesh).material as ShaderMaterial).uniforms ?? {}) && n++));
    return n;
  };

  it('is drawn for its player, an ally and a spectator, not for an enemy who sees the site', () => {
    expect([drawn(0), drawn(1), drawn()]).toEqual([2, 2, 2]);
    expect(drawn(2)).toBe(0);
  });
});

describe("the creep's reach kept by zone", () => {
  const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : pen), set: () => true });
  beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
  afterAll(() => void vi.unstubAllGlobals());

  it('goes with its building, the other zones of every side kept', () => {
    const w = createMatch(['z', 'z']);
    const pod = w.spawn('pod', 0, 40 * FP, 40 * FP);
    const net = new PowerNet(new Scene(), w.map, new DataTexture(new Uint8Array(4), 1, 1), false);
    const draw = () => (w.step([]), net.update(w, () => true, () => true, false));
    draw();
    const first = creep.zones;
    w.remove(pod);
    draw();
    expect(creep.zones.length).toBe(first.length - 1);
    expect(keepReach(w.map, first)).toBe(first.length - 1); // the Pod's own, asked for too, is gone
  });
});
