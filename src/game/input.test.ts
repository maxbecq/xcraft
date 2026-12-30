// @ts-expect-error node types are not in the app's tsconfig
import { readFileSync } from 'node:fs';
import { Bone, Box3, BufferAttribute, Group, Matrix4, Mesh, BoxGeometry, MeshBasicMaterial, OrthographicCamera, Raycaster, Skeleton, SkinnedMesh, Vector2, Vector3 } from 'three';
import { createMap, LEVEL_HEIGHT } from '../map';
import { FP } from '../sim/fixed';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BakedBones, readBaked } from '../render/bakedbones';
import type { Entity } from '../sim/world';
import { Input } from './input';

// input.ts sets its cursors on the page as it loads.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document ??= { documentElement: { style: { setProperty() {} } } };
});

// Input bound to nothing: only the fields the methods under test read.
const bare = (fields: Record<string, unknown>) => Object.assign(Object.create(Input.prototype), fields) as Record<string, any>;

it('projects and picks in the new canvas bounds after a phone turns upright', async () => {
  const viewport = { innerWidth: 800, innerHeight: 400 };
  vi.stubGlobal('window', viewport);
  try {
    let bounds = { left: 0, top: 0, width: 800, height: 400 };
    const camera = new OrthographicCamera(-4, 4, 2, -2, 0.1, 100);
    camera.position.z = 10;
    camera.updateMatrixWorld(true);
    const terrain = new Mesh(new BoxGeometry(20, 20, 1).translate(0, 0, -0.5), new MeshBasicMaterial());
    const point = new Vector3(0.5, 1, 0);
    const root = new Mesh(new BoxGeometry(0.25, 0.25, 0.25), new MeshBasicMaterial());
    root.position.copy(point);
    root.updateMatrixWorld(true);
    root.userData.id = 1;
    const unit = { id: 1, owner: 0, def: { kind: 'unit' } };
    const click = vi.fn(() => true);
    const input = bare({
      mobile: true,
      player: 0,
      spectator: true,
      canvas: { getBoundingClientRect: () => bounds },
      hooks: { camera: () => camera, terrain, roots: () => [root], click },
      raycaster: new Raycaster(),
      world: { entities: new Map([[1, unit]]) },
    });

    expect(input.toScreen(point)).toEqual({ x: 450, y: 100 });
    await Promise.resolve();

    Object.assign(viewport, { innerWidth: 400, innerHeight: 800 });
    bounds = { left: 12, top: 40, width: 360, height: 720 };
    Object.assign(camera, { left: -1, right: 1 });
    camera.updateProjectionMatrix();

    expect(input.toScreen(point)).toEqual({ x: 282, y: 220 });
    input.tap(282, 220);
    expect(click).toHaveBeenCalledWith(0, point, false, unit);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('a point over a chasm is the one under the cursor at the ground’s level, whatever is drawn down there (backlog 522)', () => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
  camera.position.set(4, 20, 24); // looking down at 45°
  camera.lookAt(4, 0, 4);
  camera.updateMatrixWorld(true);
  // Ground on the rows 0 to 3, a chasm on 4 to 7: bottomless, then with a floor 7 down.
  const ground = new Mesh(new BoxGeometry(8, 1, 4).translate(4, -0.5, 2), new MeshBasicMaterial());
  const floor = new Mesh(new BoxGeometry(80, 1, 80).translate(4, -7.5, 4), new MeshBasicMaterial());
  const chasm = Uint8Array.from({ length: 64 }, (_, i) => (i >= 32 ? 1 : 0));
  for (const terrain of [ground, new Group().add(ground.clone(), floor)]) {
    const input = bare({ viewRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), hooks: { camera: () => camera, terrain }, map: { width: 8, chasm, level: new Uint8Array(64) }, raycaster: new Raycaster() });
    for (const at of [new Vector3(3.5, 0, 6.5), new Vector3(3.5, 0, 1.5)]) {
      const s = input.toScreen(at);
      const p = input.groundAt(s.x, s.y);
      expect(p.distanceTo(at)).toBeLessThan(0.05);
    }
  }
});

it('a point over a chasm cut in higher ground is at that ground’s level (Thermes, Origine on the city planet: level 1)', () => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
  camera.position.set(4, 20, 24);
  camera.lookAt(4, 0, 4);
  camera.updateMatrixWorld(true);
  const chasm = Uint8Array.from({ length: 64 }, (_, i) => (i >= 32 ? 1 : 0));
  // Level 1 on the rows 4 and 5, then level 0; the ground behind it, on the rows 0 to 3, at level 1.
  const level = Uint8Array.from({ length: 64 }, (_, i) => (i < 48 ? 1 : 0));
  const terrain = new Mesh(new BoxGeometry(8, 1, 4).translate(4, LEVEL_HEIGHT - 0.5, 2), new MeshBasicMaterial());
  const input = bare({ viewRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), hooks: { camera: () => camera, terrain }, map: { width: 8, chasm, level }, raycaster: new Raycaster() });
  for (const at of [new Vector3(3.5, LEVEL_HEIGHT, 2.5), new Vector3(3.5, LEVEL_HEIGHT, 4.5), new Vector3(3.5, LEVEL_HEIGHT, 5.5), new Vector3(3.5, 0, 7.5)]) {
    const s = input.toScreen(at);
    expect(input.groundAt(s.x, s.y).distanceTo(at)).toBeLessThan(0.05);
  }
});

describe('a tap with a worker selected', () => {
  const worker = { id: 1, type: 'ouvrier', owner: 0, buildLeft: 0, def: { kind: 'unit', worker: true } } as unknown as Entity;
  const other = { id: 2, type: 'soldat', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
  const field = { id: 3, type: 'minerai', owner: -1, buildLeft: 0, def: { kind: 'resource' } } as unknown as Entity;
  const tapping = (picks: (harvest: boolean) => Entity | undefined) => {
    const orders: (Entity | undefined)[] = [];
    const input = bare({
      player: 0,
      army: false,
      selected: new Set([worker.id]),
      lastTap: { time: 0, type: '' },
      hooks: {},
      world: { entities: new Map([[1, worker], [2, other], [3, field]]) },
      groundAt: () => ({ x: 4, z: 4 }),
      entityAt: (_x: number, _y: number, harvest = false) => picks(harvest),
      orderAt: (_x: number, _z: number, target?: Entity) => orders.push(target),
      containerAt: () => undefined, // nothing here to get into (see the Puits below)
    });
    input.tap(10, 10);
    return { input, orders };
  };

  it('on the edge of another of ours standing before a field selects that unit, no harvest given', () => {
    const { input, orders } = tapping((harvest) => (harvest ? field : other));
    expect(orders).toEqual([]);
    expect([...input.selected]).toEqual([other.id]);
  });

  it('on the field, the order harvests it', () => {
    const { orders } = tapping((harvest) => (harvest ? field : undefined));
    expect(orders).toEqual([field]);
  });
});

describe('a tap on our god with Esprits selected (the user, 05/12)', () => {
  it('on her body, off her feet: selects her, no order to the Esprits', () => {
    const esprit = { id: 1, type: 'esprit', owner: 0, buildLeft: 0, def: { kind: 'unit', worker: true } } as unknown as Entity;
    const gaia = { id: 2, type: 'gaia', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
    const orders: (Entity | undefined)[] = [];
    const input = bare({
      player: 0,
      army: false,
      picks: 0,
      selected: new Set([esprit.id]),
      lastTap: { time: 0, type: '' },
      hooks: {},
      world: { entities: new Map([[1, esprit], [2, gaia]]) },
      groundAt: () => ({ x: 4, z: 4 }),
      // Off her feet: only an aimed pick takes the god (see pickAt).
      entityAt: (_x: number, _y: number, _harvest = false, aim = false) => (aim ? gaia : undefined),
      orderAt: (_x: number, _z: number, target?: Entity) => orders.push(target),
      containerAt: () => undefined, // nothing here to get into (see the Puits below)
      own: () => [esprit],
    });
    input.tap(10, 10);
    expect(orders).toEqual([]);
    expect([...input.selected]).toEqual([gaia.id]);
  });
});

describe('a tap in a gap of our building, Gaïa selected (the user, 05/12)', () => {
  const gaia = { id: 1, type: 'gaia', owner: 0, buildLeft: 0, def: { kind: 'unit', builder: true } } as unknown as Entity;
  const temple = { id: 2, type: 'temple', owner: 0, buildLeft: 0, tx: 10, ty: 10, def: { kind: 'building', size: 3 } } as unknown as Entity;
  const tapAt = (gx: number, gz: number) => {
    const orders: (Entity | undefined)[] = [];
    const input = bare({
      player: 0,
      army: false,
      picks: 0,
      selected: new Set([gaia.id]),
      lastTap: { time: 0, type: '' },
      hooks: {},
      world: { entities: new Map([[1, gaia], [2, temple]]) },
      groundAt: () => ({ x: gx, z: gz }),
      entityAt: () => undefined, // the ray meets nothing: a gap in the model
      orderAt: (_x: number, _z: number, target?: Entity) => orders.push(target),
      containerAt: () => undefined, // nothing here to get into (see the Puits below)
      own: () => [gaia],
    });
    input.tap(10, 10);
    return { input, orders };
  };

  it('inside its footprint: picks the building, Gaïa stays', () => {
    const { input, orders } = tapAt(11.5, 12.9);
    expect(orders).toEqual([]);
    expect([...input.selected]).toEqual([temple.id]);
  });

  it('just off its edge, within the margin: picks it too', () => {
    expect([...tapAt(13.2, 11).input.selected]).toEqual([temple.id]);
  });

  it('well off it: the ground, Gaïa goes there', () => {
    const { input, orders } = tapAt(16, 11);
    expect(orders).toEqual([undefined]);
    expect([...input.selected]).toEqual([gaia.id]);
  });
});

describe('what the ray under the cursor skips', () => {
  it('a mesh inside a group marked noPick (a well\'s sparks) is not the well', () => {
    const well = { id: 5, def: { kind: 'resource' } } as unknown as Entity;
    const root = new Group();
    root.userData.id = 5;
    const fx = new Group();
    fx.userData.noPick = true;
    const spark = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    fx.add(spark);
    root.add(fx);
    root.updateMatrixWorld(true);
    const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld(true);
    const input = bare({
      raycaster: new Raycaster(),
      hooks: { camera: () => camera, roots: () => [root] },
      world: { entities: new Map([[5, well]]) },
      map: { width: 8 },
      ndc: () => new Vector2(0, 0),
      caughtAt: () => undefined,
    });
    expect(input.entityAt(0, 0)).toBeUndefined();
    fx.userData.noPick = false;
    expect(input.entityAt(0, 0)).toBe(well);
  });
});

describe('a hidden piece of a model under the cursor', () => {
  /** What a click takes of a unit made of a piece in a hidden group, in the way, and a body (or none) off the cursor. */
  function picked(shown: 'body' | 'nothing' | 'effect', piece = false, model = true): Entity | undefined {
    const unit = { id: 5, def: { kind: 'building' } } as unknown as Entity;
    const root = new Group();
    root.userData.id = 5;
    const [body, held, shield] = [new Group(), new Group(), new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())];
    held.visible = piece;
    held.add(shield);
    const torso = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    torso.position.x = 3;
    torso.visible = shown !== 'nothing';
    torso.userData.noPick = shown === 'effect';
    body.add(held, torso);
    body.visible = model;
    root.add(body);
    root.updateMatrixWorld(true);
    const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld(true);
    return bare({
      raycaster: new Raycaster(),
      hooks: { camera: () => camera, roots: () => [root] },
      world: { entities: new Map([[5, unit]]) },
      map: { width: 8 },
      ndc: () => new Vector2(0, 0),
      caughtAt: () => undefined,
    }).entityAt(0, 0);
  }

  it('takes no click (a shield not researched yet), and takes one once it shows', () => {
    expect(picked('body')).toBeUndefined();
    expect(picked('body', true)?.id).toBe(5);
  });

  it('a body hidden whole still answers: a walker in its shut egg, a site before its walls', () => {
    expect(picked('nothing')?.id).toBe(5);
    expect(picked('effect')?.id).toBe(5);
    expect(picked('body', true, false)?.id).toBe(5);
  });
});

describe('a god under the cursor', () => {
  // A god in the frame of render/models.ts: its body 1 wide and 3 tall, a wing out to x 1.75, its circle of ether on
  // the ground 6 across; a camera looking down -z.
  // `zone`: whether the cursor lies in the god's catch zone round its feet (godZone, stubbed here); out of it, a
  // building stands behind the god.
  const scene = async (dwarfZ?: number, zone = true) => {
    const { godPick, silhouette } = await import('../render/models');
    const god = { id: 7, def: { kind: 'unit' } } as unknown as Entity;
    const dwarf = { id: 8, def: { kind: 'unit' } } as unknown as Entity;
    const temple = { id: 9, def: { kind: 'building' } } as unknown as Entity;
    const body = new Group();
    const torso = new Mesh(new BoxGeometry(1, 3, 1).translate(0, 1.5, 0), new MeshBasicMaterial({ name: 'gold' }));
    const wing = new Mesh(new BoxGeometry(1, 0.5, 0.2).translate(1.25, 2, 0), new MeshBasicMaterial({ name: 'turq' }));
    const circle = new Mesh(new BoxGeometry(6, 0.05, 6), new MeshBasicMaterial({ name: 'ether' }));
    body.add(torso, wing, circle);
    const box = silhouette(body);
    const root = new Group();
    root.userData.id = 7;
    root.add(body);
    godPick(body, box);
    const roots = [root];
    if (dwarfZ !== undefined) {
      const d = new Group();
      d.userData.id = 8;
      d.add(new Mesh(new BoxGeometry(0.3, 0.6, 0.3).translate(0.3, 0.5, dwarfZ), new MeshBasicMaterial()));
      roots.push(d);
    }
    const t = new Group();
    t.userData.id = 9;
    t.add(new Mesh(new BoxGeometry(8, 8, 1).translate(0, 0, -5), new MeshBasicMaterial()));
    if (!zone) roots.push(t);
    for (const r of roots) r.updateMatrixWorld(true);
    const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld(true);
    const input = bare({
      raycaster: new Raycaster(),
      hooks: { camera: () => camera, roots: () => roots },
      world: { entities: new Map([[7, god], [8, dwarf], [9, temple]]) },
      map: { width: 8 },
      sees: () => true,
      caughtAt: () => undefined,
      godZone: () => (zone ? { x0: -1, y0: -1, x1: 1, y1: 1 } : { x0: 10, y0: 10, x1: 20, y1: 20 }),
    });
    const at = (x: number, y: number, aim = false) => {
      input.ndc = () => new Vector2(x / 5, y / 5);
      return input.entityAt(0, 0, false, aim);
    };
    return { box, at, god, dwarf, temple };
  };

  it("alone under the cursor, is caught by its figure, wings included, where its feet's zone holds the cursor (0.9.213)", async () => {
    const { box, at, god } = await scene();
    expect(box.max.x).toBeCloseTo(1.75);
    expect(box.min.x).toBeCloseTo(-0.5);
    expect(at(0, 2)).toBe(god);
    expect(at(1.6, 2)).toBe(god);
    expect(at(2.5, 0.01)).toBeUndefined();
  });

  it('a click on its upper body, out of that box, takes the building behind it (the user, 04/12)', async () => {
    const { at, temple } = await scene(undefined, false);
    expect(at(0, 2)).toBe(temple);
    expect(at(1.6, 2)).toBe(temple);
  });

  it('an order in its box but off its figure and its feet takes what is behind (the user, 05/12: Gaïa before the Porte)', async () => {
    // Under the wing, beside the torso: in the box round the figure (wing included), on none of its meshes.
    const { at, god, temple } = await scene(undefined, false);
    expect(at(1.25, 1, true)).toBe(temple);
    expect(at(1.25, 2, true)).toBe(god); // on the wing
    expect(at(0, 2.5, true)).toBe(god); // on the torso
  });

  it('gives way to any other unit under the cursor, inside its box or behind it (the user, 04/12)', async () => {
    expect((await scene(0.2)).at(0.3, 0.5)).toMatchObject({ id: 8 });
    expect((await scene(-3)).at(0.3, 0.5)).toMatchObject({ id: 8 });
  });
});

describe('a dragged box', () => {
  const unit = (id: number, owner: number) => ({ id, owner, def: { kind: 'unit', radius: 0.4 } }) as unknown as Entity;
  const boxing = (spectator: boolean) =>
    bare({
      player: 0,
      spectator,
      world: { entities: new Map([[1, unit(1, 0)], [2, unit(2, 1)], [3, unit(3, -1)]]) },
      screenOf: () => ({ x: 5, y: 5 }),
    }).inBox({ x: 0, y: 0, w: 10, h: 10 });

  it('in a game takes only our units', () => {
    expect(boxing(false)).toEqual([1]);
  });

  it('for a spectator takes every side\'s units, not neutrals', () => {
    expect(boxing(true)).toEqual([1, 2]);
  });
});

describe('an order on a god (QA 0.9.225, M2)', () => {
  it('takes it by its whole figure, its head as much as its feet', async () => {
    const { godPick, silhouette } = await import('../render/models');
    const god = { id: 7, def: { kind: 'unit' } } as unknown as Entity;
    const temple = { id: 9, def: { kind: 'building' } } as unknown as Entity;
    const body = new Group();
    body.add(new Mesh(new BoxGeometry(1, 3, 1).translate(0, 1.5, 0), new MeshBasicMaterial({ name: 'gold' })));
    const root = new Group();
    root.userData.id = 7;
    root.add(body);
    godPick(body, silhouette(body));
    const t = new Group();
    t.userData.id = 9;
    t.add(new Mesh(new BoxGeometry(8, 8, 1).translate(0, 0, -5), new MeshBasicMaterial()));
    for (const r of [root, t]) r.updateMatrixWorld(true);
    const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld(true);
    const input = bare({
      raycaster: new Raycaster(),
      hooks: { camera: () => camera, roots: () => [root, t] },
      world: { entities: new Map([[7, god], [9, temple]]) },
      map: { width: 8 },
      sees: () => true,
      caughtAt: () => undefined,
      godZone: () => ({ x0: 10, y0: 10, x1: 20, y1: 20 }), // the cursor off its feet
    });
    input.ndc = () => new Vector2(0, 2.5 / 5);
    expect(input.entityAt(0, 0, false, true)).toBe(god);
    expect(input.entityAt(0, 0)).toBe(temple); // a left click to select still goes through to the building
  });
});

describe("a god's catch zone follows its body drawn off its place (QA 0.9.225, M1)", () => {
  it('moves by the shift, as its ring does', () => {
    vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 1000 });
    try {
      const camera = new OrthographicCamera(-50, 50, 50, -50, 0.1, 1000);
      camera.position.set(30, 100, 30);
      camera.lookAt(30, 0, 30);
      camera.updateMatrixWorld(true);
      const gaia = { id: 7, type: 'gaia', x: 30 * FP, y: 30 * FP, radius: 2 * FP, def: { kind: 'unit' } } as unknown as Entity;
      const zone = (shift: [number, number]) =>
        bare({ map: createMap(), hooks: { camera: () => camera, shift: () => shift } }).godZone(gaia) as { x0: number; x1: number };
      const still = zone([0, 0]);
      const moved = zone([2, 0]);
      expect(moved.x0 - still.x0).toBeCloseTo(20); // 2 tiles, 10 px a tile
      expect(moved.x1 - still.x1).toBeCloseTo(20);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the catch box of a rigged unit whose skeleton is detached (QA 0.9.225, G1)', () => {
  it('stands on the unit, not at the map corner', () => {
    const bone = new Bone();
    const tip = new Bone();
    tip.position.set(0, 2, 0);
    bone.add(tip);
    const skin = new SkinnedMesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial());
    skin.bind(new Skeleton([bone, tip]));
    skin.bindMode = 'detached';
    const root = new Group();
    root.position.set(14, 0, 28);
    root.add(skin);
    root.updateMatrixWorld(true);
    bone.updateMatrixWorld(true);
    const box = bare({}).modelBox(root) as Box3;
    const c = box.getCenter(new Vector3());
    expect(c.x).toBeCloseTo(14);
    expect(c.z).toBeCloseTo(28);
  });
});

it('catches the walking Branche by its points as its bones hold them now, not by its box at rest', () => {
  const bones = new BakedBones(readBaked(new Uint8Array(readFileSync('public/models/branche-clips.bin')).buffer));
  // One bone carries the whole box, 5 along x from where it was made; no other counts.
  bones.m.fill(0);
  for (const [k, n] of [[0, 1], [5, 1], [10, 1], [15, 1], [12, 5]]) bones.m[k] = n;
  const geometry = new BoxGeometry(2, 3, 2, 8, 8, 8).translate(0, 1.5, 0);
  const n = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(n * 4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => +(i % 4 === 0)), 4));
  const skin = new SkinnedMesh(geometry, new MeshBasicMaterial());
  skin.bind(bones, new Matrix4());
  skin.bindMode = 'detached';
  skin.userData.baked = true;
  const root = new Group();
  root.position.set(14, 0, 28);
  root.add(skin);
  root.updateMatrixWorld(true);
  const box = bare({}).modelBox(root) as Box3;
  expect(box.min.x).toBeGreaterThanOrEqual(18); // 14 + 5 - 1
  expect(box.max.x).toBeLessThanOrEqual(20);
  expect(box.getSize(new Vector3()).y).toBeGreaterThan(2.5);
});

it('does not catch a walking Branche by the empty corner of its box', () => {
  vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 1000 });
  try {
    const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100); // 100 px a tile, seen from the front
    camera.position.set(0, 0, 50);
    camera.updateMatrixWorld(true);
    // A thin trunk under a wide crown.
    const root = new Group().add(new Mesh(new BoxGeometry(0.2, 4, 0.2)), new Mesh(new BoxGeometry(4, 0.5, 0.2).translate(0, 1.75, 0)));
    root.updateMatrixWorld(true);
    const input = bare({ hooks: { camera: () => camera } });
    const near = (x: number, y: number) => input.nearParts(root, x, y, input.measureRect(root));
    expect(near(500, 600)).toBe(true); // its trunk
    expect(near(350, 325)).toBe(true); // its crown
    expect(near(350, 600)).toBe(false); // beside its trunk, under its crown
  } finally {
    vi.unstubAllGlobals();
  }
});

it('still catches a Z machine by its bones, plain nodes and no Bone (models.ts rigidSkin)', () => {
  const node = new Group();
  node.position.set(0, 2, 0);
  const skin = new SkinnedMesh(new BoxGeometry(9, 9, 9), new MeshBasicMaterial());
  const root = new Group();
  root.add(node, skin);
  skin.bind(new Skeleton([node as unknown as Bone]));
  root.updateMatrixWorld(true);
  const box = bare({}).modelBox(root) as Box3;
  expect(box.getCenter(new Vector3()).y).toBeCloseTo(2);
  expect(box.getSize(new Vector3()).x).toBeLessThan(2); // the bone's pad, not the 9 of its geometry
});

describe('the catch box of a shape-keyed body (the Drakes, the user 11/12)', () => {
  it('holds its pose of the moment, not every pose its shape keys reach', () => {
    // A wing 2 wide whose one shape key spreads it to 6 wide, the key at rest: 2 wide, as drawn.
    const g = new BoxGeometry(2, 0.2, 1);
    const pos = g.getAttribute('position');
    const spread = new BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let i = 0; i < pos.count; i++) spread.setX(i, Math.sign(pos.getX(i)) * 2);
    g.morphAttributes.position = [spread];
    g.morphTargetsRelative = true;
    const wing = new Mesh(g, new MeshBasicMaterial());
    wing.updateMorphTargets();
    const root = new Group();
    root.add(wing);
    root.updateMatrixWorld(true);
    const width = () => (bare({}).modelBox(root) as Box3).getSize(new Vector3()).x;
    expect(width()).toBeLessThan(2.5); // 2, and the bones' pad
    wing.morphTargetInfluences![0] = 1;
    expect(width()).toBeGreaterThan(5.9); // spread: 6
  });
});

describe("the catch zone of a long rigged body seen along the diagonal (the Sphinx, the user 06/12)", () => {
  it('holds its bones on screen, not the far top corner of their world box', () => {
    // Nose to tail across the view (the world's diagonal), its spine one tile up: seen in profile, from above.
    const bones = [-1.2, 0, 1.2].map((x) => {
      const b = new Bone();
      b.position.set(x, 1, -x);
      return b;
    });
    const root = new Group();
    const skin = new SkinnedMesh(new BoxGeometry(2.4, 1, 0.4), new MeshBasicMaterial());
    root.add(skin, ...bones);
    skin.bind(new Skeleton(bones));
    root.updateMatrixWorld(true);
    const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
    camera.position.set(20, 20, 20);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 1000 });
    try {
      const input = bare({ hooks: { camera: () => camera } });
      const rect = input.modelRect(root) as { y0: number; y1: number };
      const loose = input.rectOf(input.modelBox(root)) as { y0: number; y1: number };
      const spine = new Vector3(0, 1, 0).project(camera);
      const at = ((1 - spine.y) / 2) * 1000;
      expect(rect.y0).toBeLessThan(at);
      expect(rect.y1).toBeGreaterThan(at);
      expect(rect.y0).toBeGreaterThan(loose.y0 + 20); // the world box rose well over it
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('a click with the option army, round the gods (the user, 05/12)', () => {
  const thor = { id: 1, type: 'thor', owner: 0, def: { kind: 'unit', unique: true, faction: 'dieux' } } as unknown as Entity;
  const nain = { id: 2, type: 'nain', owner: 0, def: { kind: 'unit', faction: 'dieux' } } as unknown as Entity;
  const nain2 = { id: 3, type: 'nain', owner: 0, def: { kind: 'unit', faction: 'dieux' } } as unknown as Entity;
  const clicking = () =>
    bare({
      player: 0,
      army: true,
      picks: 0,
      selected: new Set<number>(),
      lastClick: { time: 0, type: '' },
      world: { entities: new Map([[1, thor], [2, nain], [3, nain2]]), weapon: () => ({}), fightsWith: () => ({}), abilitiesFor: () => [] },
      onScreen: () => true,
    });

  it('a click on a god picks it alone', () => {
    const input = clicking();
    input.pick(thor, false, false);
    expect([...input.selected]).toEqual([1]);
  });

  it('a click on a soldier picks the army on screen, without the god', () => {
    const input = clicking();
    input.pick(nain, false, false);
    expect([...input.selected].sort()).toEqual([2, 3]);
  });

  it('a click on a foe’s soldier picks it alone', () => {
    const foe = { ...nain2, owner: 1 } as Entity;
    const input = clicking();
    input.world.entities.set(3, foe);
    input.pick(foe, false, false);
    expect([...input.selected]).toEqual([3]);
  });

  it('watching (spectator, replay), a click on a soldier picks it alone', () => {
    const input = clicking();
    input.spectator = true;
    input.pick(nain, false, false);
    expect([...input.selected]).toEqual([2]);
  });
});

describe('the selection study of 05/12 (R1, R4, R6)', () => {
  const thor = { id: 7, type: 'thor', owner: 0, def: { kind: 'unit', unique: true, faction: 'dieux', radius: 1.36 } } as unknown as Entity;
  const nain = { id: 8, type: 'nain', owner: 0, def: { kind: 'unit', radius: 0.4 } } as unknown as Entity;
  const temple = { id: 9, type: 'temple', owner: 0, def: { kind: 'building', size: 3 } } as unknown as Entity;
  // A Nain standing on the middle of Thor's feet: both drawn round (100, 100) on screen, nothing for the ray.
  const zones = (fields: Record<string, unknown> = {}) =>
    bare({
      player: 0,
      spectator: false,
      world: { entities: new Map([[7, thor], [8, nain], [9, temple]]) },
      hooks: { roots: () => [] },
      sees: () => true,
      screenOf: () => ({ x: 100, y: 100 }),
      godZone: () => ({ x0: 80, y0: 90, x1: 120, y1: 110 }),
      ...fields,
    });

  it("R4: Alt + click goes through the god to the unit at his feet; a plain click there keeps him", () => {
    const input = zones();
    expect(input.caughtAt(100, 100, undefined, 'unit')).toBe(thor);
    expect(input.caughtAt(100, 100, undefined, 'unit', false)).toBe(nain);
    expect(input.entityAt(100, 100, false, false, true)).toBe(nain);
  });

  it('R4: Alt + click with no plain unit there picks nothing, neither the god nor a building', () => {
    const input = zones({ world: { entities: new Map([[7, thor], [9, temple]]) } });
    expect(input.entityAt(100, 100, false, false, true)).toBeUndefined();
  });

  it('R6: a box over his feet takes Thor with the Nain; with Alt, the Nain alone', () => {
    const input = zones();
    const box = { x: 90, y: 90, w: 20, h: 20 };
    expect(input.inBox(box).sort()).toEqual([7, 8]);
    expect(input.inBox(box, false)).toEqual([8]);
  });

  it('R1: the ring shows what a left click takes; the cursor, with ours selected, what an order takes', () => {
    const input = zones({
      hoverQueued: false,
      lastHoverPick: -Infinity,
      hoverColor: '',
      altHeld: false,
      dragStart: null,
      grab: null,
      own: () => [nain],
      rayHits: () => [],
      // On Thor's chest before the Temple: a left click takes the Temple, an order Thor.
      pickFrom: (_x: number, _y: number, _h: unknown, _harvest: boolean, aim: boolean) => (aim ? thor : temple),
      entityAt: () => nain,
      world: { entities: new Map([[7, thor], [8, nain], [9, temple]]), hostile: () => false },
      animateCursor() {},
    });
    input.hoverCursor(100, 60);
    expect(input.hovered).toBe(temple);
    input.altHeld = true;
    input.lastHoverPick = -Infinity;
    input.hoverCursor(100, 60);
    expect(input.hovered).toBe(nain); // Alt: the unit a click would take through him
  });

  it('Alt + right click: the order goes to the unit at his feet, through the god; a plain right click to Thor', () => {
    const input = zones({ map: { width: 8 }, own: () => [nain], rayHits: () => [], groundAt: () => null });
    expect(input.orderTarget(100, 100, false)).toBe(thor);
    expect(input.orderTarget(100, 100, true)).toBe(nain);
  });

  it('Alt + a spell or attack aimed on the god: it goes to the unit at his feet, as an order with Alt (point 189 b)', () => {
    const input = zones({ rayHits: () => [] });
    expect(input.aimTargetAt(100, 100)).toBe(thor);
    expect(input.aimTargetAt(100, 100, true)).toBe(nain);
  });

  it('the hover looks round the cursor once for both its picks, with the same result', () => {
    let looks = 0;
    const input = zones({
      map: { width: 8 },
      hoverQueued: false,
      lastHoverPick: -Infinity,
      hoverColor: '',
      altHeld: false,
      dragStart: null,
      grab: null,
      own: () => [nain],
      rayHits: () => [],
      world: { entities: new Map([[7, thor], [8, nain], [9, temple]]), hostile: () => false },
      animateCursor() {},
    });
    const caughtAt = input.caughtAt;
    input.caughtAt = (...a: unknown[]) => (looks++, caughtAt.apply(input, a));
    input.hoverCursor(100, 100);
    expect(input.hovered).toBe(thor);
    expect(looks).toBe(1);
  });
});

describe('an order on ours that the selected can get into (the user, 05/12: the Esprits and their Puits)', () => {
  const esprit = { id: 1, type: 'esprit', owner: 0, buildLeft: 0, def: { kind: 'unit', worker: true } } as unknown as Entity;
  const other = { id: 2, type: 'esprit', owner: 0, buildLeft: 0, def: { kind: 'unit', worker: true } } as unknown as Entity;
  const puits = { id: 3, type: 'puitsdivin', owner: 0, buildLeft: 0, tx: 10, ty: 10, def: { kind: 'building', size: 3, bunker: 4, energyRate: 2.5 } } as unknown as Entity;
  const temple = { id: 4, type: 'temple', owner: 0, buildLeft: 0, tx: 20, ty: 20, def: { kind: 'building', size: 3 } } as unknown as Entity;
  const scene = (hits: Entity[], fields: Record<string, unknown> = {}) => {
    const orders: (Entity | undefined)[] = [];
    const input = bare({
      player: 0,
      spectator: false,
      army: false,
      picks: 0,
      selected: new Set([esprit.id]),
      lastTap: { time: 0, type: '' },
      hooks: {},
      world: {
        entities: new Map([[1, esprit], [2, other], [3, puits], [4, temple]]),
        room: (t: Entity) => (t.def as { bunker?: number }).bunker ?? 0,
        boards: (u: Entity) => !!(u.def as { worker?: boolean }).worker,
      },
      rayHits: () => hits.map((e) => ({ e, seen: true, xray: true, proxy: false, feet: true })),
      groundAt: () => ({ x: 11, z: 11 }),
      // What the plain pick would take: the Esprit standing before the Puits (or seen through it).
      pickFrom: () => other,
      entityAt: () => other,
      orderAt: (_x: number, _z: number, target?: Entity) => orders.push(target),
      ...fields,
    });
    return { input, orders };
  };

  it('a right click on the Puits sends the Esprits in, not to an Esprit before it or seen behind it', () => {
    expect(scene([other, puits]).input.orderTarget(0, 0, false)).toBe(puits);
    expect(scene([puits, other]).input.orderTarget(0, 0, true)).toBe(puits);
  });

  it('in a gap of its model, its footprint holds the point: the Puits still', () => {
    expect(scene([]).input.orderTarget(0, 0, false)).toBe(puits);
  });

  it('a click beside a Transporteur, off its model, is a move there; on it, they get in (Adrien 25/12)', () => {
    const carrier = { id: 6, type: 'transporteur', owner: 0, buildLeft: 0, def: { kind: 'unit', transport: [8] } } as unknown as Entity;
    const soldier = { id: 7, type: 'soldat', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
    const world = { entities: new Map([[6, carrier], [7, soldier]]), room: (t: Entity) => ((t.def as { transport?: number[] }).transport ? 8 : 0), boards: () => true };
    const at = (hits: Entity[], selected: number[]) => scene(hits, { world, selected: new Set(selected), groundAt: () => ({ x: 30, z: 30 }), pickFrom: () => carrier }).input.orderTarget(0, 0, false);
    expect(at([], [7])).toBeUndefined();
    expect(at([carrier], [7])).toBe(carrier);
    expect(at([], [6])).toBe(carrier); // nobody to get in: as before
  });

  it('an attack by one alone drawn before its target takes the target, not itself (Adrien 25/12); a spell still takes it', () => {
    const own = { id: 6, type: 'behemoth', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
    const dragon = { id: 7, type: 'dragon', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
    const world = { entities: new Map([[6, own], [7, dragon]]) };
    const at = (hits: Entity[], striking: boolean, selected = [6]) => {
      const { input } = scene(hits, { world, selected: new Set(selected), hooks: { striking: () => striking }, entityAt: () => own });
      delete (input as unknown as { pickFrom?: unknown }).pickFrom;
      return input.aimTargetAt(0, 0);
    };
    expect(at([own, own, dragon], true)).toBe(dragon);
    expect(at([own, dragon], false)).toBe(own);
    expect(at([own], true)).toBe(own); // nothing behind it
    expect(at([own, dragon], true, [6, 7])).toBe(own); // the Dragon strikes it
  });

  it('a building nobody selected gets into gives the order as before', () => {
    const { input } = scene([temple], { groundAt: () => ({ x: 21, z: 21 }) });
    expect(input.orderTarget(0, 0, false)).toBe(other);
  });

  it('nothing selected that gets in (a soldier): the plain pick', () => {
    const soldat = { id: 5, type: 'soldat', owner: 0, buildLeft: 0, def: { kind: 'unit' } } as unknown as Entity;
    const { input } = scene([puits], { selected: new Set([5]) });
    input.world.entities.set(5, soldat);
    expect(input.orderTarget(0, 0, false)).toBe(other);
  });

  it('a tap on the Puits, Esprits selected: they go in, the Puits is not selected', () => {
    const { input, orders } = scene([puits], { entityAt: () => puits });
    input.tap(10, 10);
    expect(orders).toEqual([puits]);
    expect([...input.selected]).toEqual([esprit.id]);
  });
});

describe('idle producers', () => {
  it('lists a summoning god with nothing queued, as the Porte (05/12)', () => {
    const ent = (id: number, kind: string, trains: string[] | undefined, queue: string[] = [], extra = {}) =>
      ({ id, type: `t${id}`, owner: 0, buildLeft: 0, queue, def: { kind, trains }, ...extra }) as unknown as Entity;
    const list = [
      ent(1, 'building', ['archer']), // Porte d'Asgaard, idle
      ent(2, 'unit', ['nain']), // Thor, idle
      ent(3, 'unit', ['minotaure'], ['minotaure']), // Apollon, summoning
      ent(4, 'unit', undefined), // a soldier
      ent(5, 'unit', ['nain'], [], { owner: 1 }), // a foe's god
    ];
    const input = bare({ player: 0, world: { entities: new Map(list.map((e) => [e.id, e])) } });
    expect(input.idleProducers().map((e: Entity) => e.id)).toEqual([1, 2]);
  });
});

it('a Double énergétique goes with the army as the unit it copies (point 363)', async () => {
  const { createMatch } = await import('../sim/setup');
  const w = createMatch(['isdaris', 'isdaris']);
  const input = bare({ player: 0, world: w });
  for (const type of ['druide', 'archer']) {
    const copy = w.spawn(type, 0, 20 * FP, 20 * FP);
    copy.illusion = true;
    expect(input.fighter(copy)).toBe(true);
  }
});

describe('a double click on a Z socle (Adrien 20/12)', () => {
  const socle = (id: number, type: string, kit: string, tier: number) =>
    ({ id, owner: 0, type, kit, tier, def: { kind: 'unit', weaponLevel: 1 }, order: null }) as unknown as Entity;
  const all = [socle(1, 'quadripode', 'laser', 1), socle(2, 'quadripode', 'laser', 3), socle(3, 'quadripode', '', 1), socle(4, 'hexapode', 'laser', 1)];
  const input = bare({ player: 0, world: { entities: new Map(all.map((e) => [e.id, e])) }, onScreen: () => true });

  it('takes the socles of its kind with its weapon, whatever their tier', () => {
    expect(input.sameOnScreen('quadripode', all[0])).toEqual([1, 2]);
    expect(input.sameOnScreen('quadripode', all[2])).toEqual([3]);
  });

  it('Ctrl takes them all, whatever they carry', () => {
    expect(input.sameOnScreen('quadripode')).toEqual([1, 2, 3]);
  });
});

describe('phones: a tap on bare ground, then a drag from the second press (point 613)', () => {
  const setup = (fields: Record<string, unknown> = {}) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const [ordered, pan, zoom, issue] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const input = bare({
      mobile: true, touches: new Map(), touchMode: null, dragStart: null, selected: new Set([1]), box: { hidden: true, style: {} },
      emptyTap: { time: -Infinity, x: 0, y: 0 }, boxNext: false, undo: [], lastTap: { time: 0, type: '' }, hooks: { pan, zoom, issue },
      groundAt: (x: number, y: number) => new Vector3(x, 0, y), aimTargetAt: () => undefined, entityAt: () => undefined, ownBuildingAt: () => undefined,
      containerAt: () => undefined, harvesting: () => false, own: () => [{ id: 1, owner: 0, def: { kind: 'unit' }, queue: [], next: [], order: null }], orderAt: ordered, inBox: () => [2, 3], ...fields,
    });
    const at = (x: number, y: number, pointerId = 1) => ({ clientX: x, clientY: y, pointerId });
    const canvas = { setPointerCapture() {} };
    return {
      input, ordered, pan, zoom, issue,
      down: (x: number, y: number, id?: number) => input.touchDown(at(x, y, id), canvas),
      move: (x: number, y: number, id?: number) => input.touchMove(at(x, y, id)),
      up: (x: number, y: number, id?: number) => input.touchUp(at(x, y, id)),
    };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('draws a box, the order of the first tap taken back and the map staying put', () => {
    const t = setup();
    t.down(100, 100); t.up(100, 100);
    vi.advanceTimersByTime(120);
    t.down(105, 100);
    expect(t.issue).not.toHaveBeenCalled();
    t.move(160, 150);
    expect(t.issue.mock.calls).toEqual([[{ player: 0, kind: 'stop', ids: [1] }]]);
    expect(t.input.box.hidden).toBe(false);
    t.up(160, 150);
    vi.advanceTimersByTime(1000);
    expect([...t.input.selected]).toEqual([2, 3]);
    expect(t.ordered).toHaveBeenCalledTimes(1);
    expect(t.issue).toHaveBeenCalledTimes(1);
    expect(t.pan).not.toHaveBeenCalled();
  });

  it('every tap orders as the finger lifts (point 706), once, and nothing is taken back without a box', () => {
    const t = setup();
    t.down(100, 100); t.up(100, 100);
    expect(t.ordered).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(t.ordered).toHaveBeenCalledTimes(1);
    t.down(100, 100); t.up(100, 100);
    t.down(102, 100); t.up(102, 100);
    expect(t.ordered).toHaveBeenLastCalledWith(102, 100, undefined);
    expect(t.ordered).toHaveBeenCalledTimes(3);
    // A box from a long press later on: the orders stay.
    vi.advanceTimersByTime(1000);
    t.input.startBox(100, 100);
    expect(t.issue).not.toHaveBeenCalled();
  });

  it('a drag too late or too far from the tap moves the map, the order given', () => {
    for (const [wait, x] of [[300, 100], [100, 200]]) {
      const t = setup();
      t.down(100, 100); t.up(100, 100);
      vi.advanceTimersByTime(wait);
      t.down(x, 100); t.move(x + 50, 100);
      expect(t.ordered).toHaveBeenCalledTimes(1);
      expect(t.pan).toHaveBeenCalled();
      t.up(x + 50, 100);
    }
  });

  it('a second finger turns the press into a pinch, the order given', () => {
    const t = setup();
    t.down(100, 100); t.up(100, 100);
    t.down(100, 100); t.down(200, 100, 2); t.move(250, 100, 2);
    expect(t.zoom).toHaveBeenCalled();
    expect(t.ordered).toHaveBeenCalledTimes(1);
    expect(t.input.box.hidden).toBe(true);
  });

  it('never while a tap aims or places (the HUD takes it), nor on a computer', () => {
    for (const fields of [{ hooks: { pan: vi.fn(), click: () => true } }, { mobile: false }]) {
      const t = setup(fields);
      t.down(100, 100); t.up(100, 100);
      t.down(100, 100); t.move(160, 150);
      expect(t.input.touchMode).toBe('pan');
      t.up(160, 150);
    }
  });
});
