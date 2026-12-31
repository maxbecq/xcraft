import { expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import { TAILS, tailCurve, tailWeight } from './models';
import { AIM_UNDER, BACK_MOUNTS, NOSE_FIT, WING_RACKS, gunTurn } from './units';
// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };

type Gltf = {
  nodes: { name?: string; mesh?: number; translation?: number[]; scale?: number[]; extras?: Record<string, unknown> }[];
  meshes: { primitives: { indices?: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number; min?: number[]; max?: number[]; normalized?: boolean; componentType: number }[];
};

/** A shipped model's JSON chunk, after the 20-byte header. */
function gltf(name: string): Gltf {
  const bytes = readFileSync(`public/models/${name}-meshy.glb`);
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
}

// The Z buildings rebuilt by hand in Blender (tools/blender/z_<type>.py game=, 19-20/12): each one draw for its baked
// body and one per glow, at most 8 000 triangles (cut again on 23/12, points 399 and 451; the user, 20/12: SC2's buildings hold 4 000 on average, 9 600 the
// largest; tools/blender/z_cut.sh), and the building within its footprint.
it('the Z Blender buildings stay cheap and within their footprint', () => {
  // the two evolutions made from them (745) hold their base's pieces and more, the Grande Tanière three pipes over its block (the user 31/12);
  // the Centre K, its walls' pipes and its ringed hoses (the user 31/12: « Section plus circulaire »), 5 300 of them its hoses, round and in relief
  for (const [name, cap] of [['centresocles', 8000], ['grandetaniere', 9300], ['armement', 8000], ['armementplus', 11200], ['optimisation', 8000], ['centrek', 14000], ['vacarme', 8000], ['tourelle', 8000], ['podsup', 8000], ['nid', 8000], ['grandnid', 8000], ['intelligence', 6916]] as const) {
    const j = gltf(name);
    let draws = 0;
    let tris = 0;
    let reach = 0;
    for (const n of j.nodes) {
      if (n.mesh === undefined) continue;
      const t = n.translation ?? [0, 0, 0];
      const s = n.scale ?? [1, 1, 1]; // meshopt's quantised positions come back to size by their node's scale
      for (const p of j.meshes[n.mesh].primitives) {
        draws++;
        tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
        const a = j.accessors[p.attributes.POSITION];
        const k = a.normalized ? (a.componentType === 5122 ? 32767 : a.componentType === 5120 ? 127 : 1) : 1;
        for (const d of [0, 2]) reach = Math.max(reach, Math.abs((a.min![d] / k) * s[d] + t[d]), Math.abs((a.max![d] / k) * s[d] + t[d]));
      }
    }
    // the Centre de socles' welding arm: its upper arm, forearm and torch, three parts that move
    expect(draws, name).toBeLessThanOrEqual(name === 'centresocles' || name === 'grandetaniere' ? 6 : name === 'tourelle' ? 5 : name === 'podsup' ? 8 : 4); // the Tourelle's slits in the team colour, a draw of their own; the Pod supérieur's
    // two painted decals (screen, portholes), as the Pod's, its turning fins with their lit lines (one draw less on its dock: podDock) and its dimmer hatch
    expect(tris, name).toBeLessThanOrEqual(cap);
    expect(reach, name).toBeLessThanOrEqual((('size' in DEFS[name] ? DEFS[name].size : 1) / 2 + (name === 'intelligence' ? 0.14 : 0.1))); // the Intelligence's hose ends lie a little further out (0.16 before 753)
  }
  // the horns turned by zfx.ts spinHorns, their own node
  expect(gltf('vacarme').nodes.some((n) => n.name === 'vacarmeHorns')).toBe(true);
  // the Tourelle's twin gun, turned by units.ts aimWeapon
  expect(gltf('tourelle').nodes.some((n) => n.name === 'zturret')).toBe(true);
  // the Pod supérieur's fins, turned by zfx.ts spinFins
  expect(gltf('podsup').nodes.some((n) => n.name === 'zfins')).toBe(true);
});

// The Z Hexapode rebuilt in Blender (tools/blender/z_hexapode.py game=, 22/12): its lean shape (low=1), 8 000 at most.
it('the Z Hexapode stays within its budget, its legs jointed', () => {
  const j = gltf('hexapode');
  let tris = 0;
  for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  expect(tris).toBeLessThanOrEqual(5000);
  expect(j.nodes.filter((n) => /^z(leg|shin)_\d_[lr]$/.test(n.name ?? '')).length).toBe(12);
});

// The Z Quadripode rebuilt in Blender (tools/blender/z_quadripode.py game=, 22/12): its lean shape (low=1), 8 000 at most.
it('the Z Quadripode stays within its budget, its legs jointed', () => {
  const j = gltf('quadripode');
  let tris = 0;
  for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  expect(tris).toBeLessThanOrEqual(5000);
  expect(j.nodes.filter((n) => /^z(leg|shin)_\d_[lr]$/.test(n.name ?? '')).length).toBe(8);
});

it('the Z Drone de combat stays within its budget, its legs jointed', () => {
  const j = gltf('dronecombat');
  let tris = 0;
  for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  expect(tris).toBeLessThanOrEqual(5500);
  expect(j.nodes.filter((n) => /^z(leg|shin)_\d_[lr]$/.test(n.name ?? '')).length).toBe(8);
});

// The Z buildings beside the seven above, and the Trône's Relais module, cut on 23/12 (points 399 and 451).
// The Intelligence suprême's round opening (745, the user 31/12) adds 556 triangles to the cut model.
it('the other cut buildings stay under 8 000 triangles, the Intelligence suprême under 8 500, the Relais under 4 000', () => {
  for (const [name, cap] of [['pod', 8000], ['assimilateur', 8000], ['centrerecherche', 8000], ['supreme', 8500], ['modrelais', 4000]] as const) {
    const j = gltf(name);
    let tris = 0;
    for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
    expect(tris, name).toBeLessThanOrEqual(cap);
  }
});

// The Z Drone rebuilt in Blender (tools/blender/z_drone.py game=, backlog 170): a worker's budget (SC2's
// workers 600 to 1 100), its arm on joints for its mining loop (units.ts droneArm), the lump in its claw and the load in
// its bin apart. At most 2 000 triangles on its tracks; its eight legs, jointed at hip and knee, in their place (745,
// tools/blender/z_drone_pattes.py, the shape the user chose) make it 2 476: 2 500, this unit only.
it('the Z Drone stays a worker, its arm and its eight legs jointed', () => {
  const j = gltf('drone');
  let tris = 0;
  for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  expect(tris).toBeLessThanOrEqual(2500);
  const names = new Set(j.nodes.map((n) => n.name));
  for (const n of ['ztourelle', 'zepaule', 'zcoude', 'zpoignet', 'zmors_0', 'zmors_1', 'cargo', 'cargo_motte']) expect(names.has(n), n).toBe(true);
  expect(j.nodes.filter((n) => /^z(leg|shin)_[0-3]_[lr]$/.test(n.name ?? '')).length).toBe(16);
  for (const n of ['zmors_0', 'zmors_1']) expect(j.nodes.find((m) => m.name === n)?.extras?.zaxe).toHaveLength(3);
});

// The Z Mastodonte and Coléoptère rebuilt in Blender (tools/blender/z_mastodonte_2.py, z_coleoptere.py game=): one
// draw for the baked body and one per glow, their cyan strips and eyes kept whole (tools/meshy/protect.json), cut fine
// enough to keep the Mastodonte's nose and the Coléoptère's fin, the body's colour baked anew on the cut
// (tools/blender/z_cut.sh REBAKE=1). Leaner since the user's remarks (22/12): their hulls one skin, exported with low=1.
// The Mastodonte's cap is higher since its redesign (23/12): its curved legs, claws and feelers need it.
it('the Z Mastodonte and Coléoptère stay within their budget', () => {
  // (the Coléoptère S2, 23/12, tools/blender/z_coleoptere_s2.sh: its body, one light, its four wings on joints)
  for (const [name, cap, most] of [['mastodonte', 7000, 4], ['coleoptere', 5000, 6]] as const) {
    const j = gltf(name);
    let draws = 0;
    let tris = 0;
    for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) (draws++, (tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3));
    expect(draws, name).toBeLessThanOrEqual(most);
    expect(tris, name).toBeLessThanOrEqual(cap);
  }
  expect(gltf('coleoptere').nodes.filter((n) => /^zaile_[01]_[lr]$/.test(n.name ?? '')).length).toBe(4);
});

// Their weapon takes the nose gun's place, without its stand (the user 22/12), the Lance-roquettes under the flyers'
// wings and on the Quadripode's back, the
// Déchiqueteur its own claw: each other one they can carry has its fit there.
it('every weapon of the Mastodonte, the Coléoptère and the Quadripode fits their nose, their wings or their back', () => {
  for (const t of ['mastodonte', 'coleoptere', 'quadripode']) {
    expect(!!WING_RACKS[t], t).toBe(t !== 'quadripode');
    for (const k of [...(DEFS[t] as UnitDef).weapons!, 'mitrailleuse']) if (k !== 'roquettes' && k !== 'dechiqueteur') expect(NOSE_FIT[`zw_${k}`] ?? (t === 'quadripode' && BACK_MOUNTS[`zw_${k}`]), `${t} ${k}`).toBeDefined();
  }
});

// The Z Octopode rebuilt in Blender (tools/blender/z_octopode.py game=, 22/12), its lean shape (low=1), 8 000 at
// most (the user 22/12: « il faut réduire le nombre de triangle »).
it('the Z Octopode stays within its budget, its legs jointed', () => {
  const j = gltf('octopode');
  let tris = 0;
  for (const n of j.nodes) if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) tris += j.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  expect(tris).toBeLessThanOrEqual(8000);
  expect(j.nodes.filter((n) => /^zleg_\d_[lr]$/.test(n.name ?? '')).length).toBe(8);
});

// (the user 24/12: « que son canon soit orienté dans l'axe de tir »): whichever way a flyer's foe stands round and under it
it('a gun that points past straight down lies along its shot; one that cannot reach stays within its bounds', () => {
  for (let a = 0; a < 6.3; a += 0.3) for (const flat of [0.05, 0.4, 3]) for (const y of [-3, 0.5]) {
    const p = { x: flat * Math.sin(a), y, z: flat * Math.cos(a) };
    const [yaw, tilt] = gunTurn(p, AIM_UNDER);
    expect(Math.abs(yaw)).toBeLessThanOrEqual(AIM_UNDER.yaw + 1e-9);
    expect(-tilt).toBeLessThanOrEqual(AIM_UNDER.down + 1e-9);
    if (p.z < 0 && (y > 0 || flat > 2)) continue; // behind it, out of its reach: its unit turns to it
    if (Math.atan2(y, flat) > AIM_UNDER.up) continue;
    const long = Math.hypot(p.x, p.y, p.z);
    const along = (Math.sin(yaw) * Math.cos(tilt) * p.x + Math.sin(tilt) * p.y + Math.cos(yaw) * Math.cos(tilt) * p.z) / long;
    expect(along, `${a} ${flat} ${y}`).toBeCloseTo(1, 6);
  }
  expect(gunTurn({ x: 0, y: -3, z: 1 }, { yaw: 0.9, down: 0.7, up: 0.7 })).toEqual([0, -0.7]);
});

it("a tail's points pass from joint to joint without a step", () => {
  const joints = [0.2, 0.5, 0.8];
  let last = 0;
  for (let t = 0; t <= 1; t += 0.005) {
    const [k, next] = tailWeight(joints, t);
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).toBeLessThanOrEqual(1);
    const along = k + 1 + next; // how many of the joints it has passed
    expect(along - last).toBeGreaterThanOrEqual(0);
    expect(along - last).toBeLessThan(0.05);
    last = along;
  }
  expect(last).toBe(3);
});

// (the user 24/12: « qu'au repos, la fin de la queue soit dans l'alignement de l'arme, donc à l'horizontale »)
it("a tail's end lies level at rest, behind its gun", () => {
  for (const tail of Object.values(TAILS)) {
    expect(tail.idle.length).toBe(tail.strike.length);
    const [from, end] = [tail.to, 1].map((t) => tailCurve(tail).getPointAt(t));
    const falls = Math.atan2(from.y - end.y, end.z - from.z) + tail.idle.reduce((a, b) => a + b, 0);
    expect(Math.abs(falls)).toBeLessThan(0.03);
  }
});
