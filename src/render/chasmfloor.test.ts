import { BoxGeometry, Color, type Mesh, type Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.mock('./textures', async (load) => ({ ...(await load<object>()), picture: () => ({}) as Texture }));
import { createMatch } from '../sim/setup';
import { mapFile } from '../maps';
import { chasmFloor, needles } from './chasmfloor';

// The lake at the bottom of the strange world's chasms (the user, 24/12).
const def = mapFile('ile-des-jumeaux');
const { map } = createMatch(['humains', 'humains', 'humains', 'humains'], undefined, def, 'alien');
const at = (x: number, z: number) => Math.floor(z) * map.width + Math.floor(x);

describe("a chasm's floor", () => {
  it('stands its needles in the chasm, under no bridge and below the ground', () => {
    const all = needles(map, false);
    expect(all.length).toBeGreaterThan(20);
    for (const [x, z, h] of all) {
      expect(map.chasm![at(x, z)]).toBe(1);
      expect(map.arch?.[at(x, z)]).toBeFalsy();
      expect(h).toBeLessThan(4);
    }
    expect(needles(map, true).length).toBeLessThan(all.length);
  });

  it('lies under every tile of the chasms and of their bridges, never picked', () => {
    const g = chasmFloor(map, [0, 0, map.width, map.height], -5, 'lac', new Color(), () => {}, (x, z) => [x, 0, z]);
    const lake = g.children[0] as Mesh<BoxGeometry>;
    const p = lake.geometry.getAttribute('position');
    const index = lake.geometry.index!;
    const covered = new Set<number>();
    for (let k = 0; k < index.count; k += 6) covered.add(p.getZ(index.getX(k)) * 1000 + p.getX(index.getX(k)));
    for (let z = 0; z < map.height; z++) for (let x = 0; x < map.width; x++) if (map.chasm![at(x, z)] || map.arch?.[at(x, z)]) expect(covered.has(z * 1000 + x)).toBe(true);
    for (const m of g.children) expect(m.userData.noPick).toBe(true);
  });
});
