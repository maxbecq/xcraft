import { AdditiveBlending, BufferAttribute, type BufferGeometry, MeshLambertMaterial, type DataTexture, type Material, Vector2, CatmullRomCurve3, MeshStandardMaterial, TubeGeometry, CanvasTexture, RepeatWrapping, Color, CylinderGeometry, DoubleSide, Box3, type Camera, Group, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { onPalette, TEAM_COLORS } from '../access';
import { DA } from '../da';
import { type BuildingDef, halfOf } from '../data';
import { type GameMap, heightAt, LEVEL_HEIGHT } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { anchorCreep, FILM, readStands } from './creepanchor';
import { creep as creepNow, creepRim } from './creepzones';
import { CREEP_MAT, matPatch, matSheet, matTextures } from './creepmat';
import { paintBoard } from './pcb';
import { GLTFLoader, SMALL } from './gltf';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { inPlinth } from './zfoot';
import { OBELISK_TOP, SkyBeam, skyPool, skyShaft } from './skybeam';

/**
 * Additive light with soft edges: fades where the surface turns away from the eye (the silhouette of the
 * cone) and towards both ends.
 */
/** A materialisation's beam, its own lights, and how far it is faded in (-1: not drawn yet), as of `at` (seconds). */
type Warp = { g: Group; core: ShaderMaterial; glow: ShaderMaterial; fade: number; at: number };
/** How near the screen's edge an Obelisk still shows its beams, a share of half the screen (an eighth of it), and their
 * fade's length (seconds). */
const WARP_NEAR = 0.25;
const WARP_FADE = 0.35;
const corner = new Vector3();

/** Whether any of `box` (an Obelisk's whole body, foot to tip) is on `camera`'s screen or within `near` of its edge
 * (a share of half the screen). Its tip alone was tested before, against a margin in the world: in the slanted view a
 * tip stands well above the screen while the foot shows, and a margin in the world grows on the screen (point 581,
 * the vigie 23/12). Its corners' place on the screen instead; for the game's camera, looking down from far. */
export function inView(camera: Camera, box: Box3, near: number): boolean {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
    [x0, y0, x1, y1] = [Math.min(x0, corner.x), Math.min(y0, corner.y), Math.max(x1, corner.x), Math.max(y1, corner.y)];
  }
  const edge = 1 + near;
  return x1 > -edge && x0 < edge && y1 > -edge && y0 < edge;
}

function softLight(color: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, opacity: { value: 1 } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAlong;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-p.xyz);
        vAlong = uv.y;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAlong;
      void main() {
        float facing = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.6);
        float ends = smoothstep(0.0, 0.08, vAlong) * smoothstep(1.0, 0.96, vAlong);
        gl_FragColor = vec4(color, opacity * facing * ends);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

/** Where the beam leaves each power building, above its ground (model heights). */
const BEAM_TOP: Record<string, number> = { obelisque: OBELISK_TOP, emetteur: 2.75, deflecteur: 2.75, pylonesanglant: 2.75 };

let fieldTexture: CanvasTexture | null = null;
/** A soft disc with a bright rim and faint Art Deco rays: the emission zone seen from above, in white (its material
 * colours it). The disc itself stays nearly clear: a denser one veiled the ground. */
function fieldMap(): CanvasTexture {
  if (fieldTexture) return fieldTexture;
  const [S, H] = [1024, 512];
  const [c, g] = canvas2d(S);
  const fill = g.createRadialGradient(H, H, 80, H, H, H);
  fill.addColorStop(0, 'rgba(255,255,255,0.04)');
  fill.addColorStop(0.88, 'rgba(255,255,255,0.05)');
  fill.addColorStop(0.975, 'rgba(255,255,255,0.28)');
  fill.addColorStop(0.98, 'rgba(255,255,255,1)'); // a sharp line, its glow inside
  fill.addColorStop(0.992, 'rgba(255,255,255,1)');
  fill.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fill;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(H + Math.cos(a) * 120, H + Math.sin(a) * 120);
    g.lineTo(H + Math.cos(a) * 472, H + Math.sin(a) * 472);
    g.stroke();
  }
  fieldTexture = new KeptTexture(c);
  fieldTexture.anisotropy = 4;
  return fieldTexture;
}

/** The creep's textures: its circuit board (pcb.ts), and noise. */
let pcb: { board: CanvasTexture; noise: CanvasTexture } | null = null;

/** Tileable value noise, `cells` lattice cells across, two octaves, in [0, 1]. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  let k = seed;
  const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(size * size);
  for (const [n, amp] of [[cells, 0.65], [cells * 2, 0.35]] as const) {
    const lat = Array.from({ length: n * n }, rnd);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const v = (i: number, j: number) => lat[((j + n) % n) * n + ((i + n) % n)];
        const top = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx;
        const bot = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
        out[y * size + x] += (top + (bot - top) * sy) * amp;
      }
  }
  return out;
}

/**
 * Z creep: worn electronics grown into the ground, a thin dark film under its tracks, the ground showing through. Its tracks
 * run along the texture's two axes (the iso grid's diagonals on screen); along the screen's own horizontal and vertical they
 * would read as things standing up, so only short 45° corners do (pcb.ts).
 */
function pcbTextures(): NonNullable<typeof pcb> {
  if (pcb) return pcb;
  // Noise for the frayed rim (red), grime and wear (green).
  const N = 128;
  const [nc, ng] = canvas2d(N);
  const img = ng.createImageData(N, N);
  const fray = tileNoise(N, 8, 5);
  const grime = tileNoise(N, 4, 9);
  for (let i = 0; i < N * N; i++) {
    img.data[i * 4] = fray[i] * 255;
    img.data[i * 4 + 1] = grime[i] * 255;
    img.data[i * 4 + 3] = 255;
  }
  ng.putImageData(img, 0, 0);
  const noise = new KeptTexture(nc);
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.anisotropy = 4;
  // 170 pixels a tile (85 on a phone or tablet): the screen shows 60 to 90 at the usual zoom, twice that at the nearest.
  pcb = { board: paintBoard(SMALL ? 1024 : 2048), noise };
  return pcb;
}

/**
 * What the drawn network is laid out from: the nodes, then the buildings fed by them, apart, each with its type. A Pod
 * spreads a small creep of its own: a node already, it became a Pod supérieur, wider, under the same id, and nothing was
 * drawn anew until another building came (Adrien 21/12, Q48; 22/12, backlog 526).
 */
export const networkKey = (nodes: readonly { id: number; type?: string }[], fed: readonly { id: number; type?: string }[]): string => [nodes, fed].map((l) => l.map((e) => `${e.id}${e.type ?? ''}`).join(',')).join('|');

/**
 * Does the creep of `b` lie on ground in sight now (`visible`, by tile)? An enemy's is then drawn, its source seen or not
 * (the user 23/12, backlog 554, as in StarCraft II); the shader cuts it to the ground in sight (foePatch).
 */
export function creepOnView(b: Entity, visible: (tx: number, ty: number) => boolean): boolean {
  const r = (b.def as BuildingDef).power!;
  const [cx, cy] = [b.x / FP, b.y / FP];
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (visible(x, y) && Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) return true;
  return false;
}

/** The creep's material, before its shader patch. */
const creepLook = () => Object.assign(new MeshLambertMaterial({ map: CREEP_MAT ? null : pcbTextures().board, emissive: 0xffffff, emissiveIntensity: 1.6, transparent: true, depthWrite: false, side: DoubleSide }), DA ? { defines: { DA_CREEP: '' } } : {}); // (told by render/da.ts)

/** Tiles covered by one repeat of the circuit texture. */
const PCB_TILE = 12;

/**
 * Isdaris power network: the emission zone of each Obelisk and Emitter on the ground (where buildings
 * can be materialised), brighter while placing one, and beams of light linking emitters to each other
 * and back to the main building.
 */
export class PowerNet {
  private readonly root = new Group();
  /** By seat, each in its player's colour as the Z's creep (Adrien 25/12: « Mettre la zone de construction de la couleur
   * du joueur comme pour le creep Z »). Laid over the ground, not added to its light: golden light added to the pale
   * floors of Thermes or to snow was lost there. */
  private readonly fieldMaterials = ((map) => TEAM_COLORS.map((color) => new MeshBasicMaterial({ map, transparent: true, depthWrite: false, color, side: DoubleSide, opacity: DA ? 0.45 : 1 })))(fieldMap()); // (on trial, render/da.ts: fainter)
  /** Z: the same field, drawn as creep on the ground, by seat: each in its player's colour (Adrien 23/12, backlog 560). */
  private creepMaterials: MeshLambertMaterial[] = [];
  /** An enemy's creep, wires and plugs: cut away wherever the player has no vision now (fog of war). */
  private creepFoes: MeshLambertMaterial[] = [];
  private readonly creepTime = { value: 0 };
  /** Wires between Z buildings: dark rubber. */
  private readonly wireMaterial = new MeshStandardMaterial({ color: 0x17181c, metalness: 0.1, roughness: 0.55 });
  private readonly plugGeometry = new CylinderGeometry(1, 1, 1, 8);
  private readonly plugSteel = new MeshStandardMaterial({ color: 0x7d786e, metalness: 0.6, roughness: 0.5 });
  private readonly plugCopper = new MeshStandardMaterial({ color: 0xb06a34, metalness: 0.8, roughness: 0.35 });
  private readonly wireFoe = this.wireMaterial.clone();
  private readonly fieldFoes = this.fieldMaterials.map((m) => m.clone());
  private readonly plugSteelFoe = this.plugSteel.clone();
  private readonly plugCopperFoe = this.plugCopper.clone();
  /** The plug at each end of a wire, once loaded: the Z connector (tools/blender/z_connecteur.py, validated 20/12),
   * its enemy copy with the fog's cut. Till then the sleeve and ring above stand in. */
  private connector: Object3D | null = null;
  private connectorFoe: Object3D | null = null;
  /** Whether an owner is the viewer's enemy (set at each update). */
  private foe: (owner: number) => boolean = () => false;
  private readonly beamMaterial = new MeshBasicMaterial({ color: 0xfff0c0, transparent: true, depthWrite: false, blending: AdditiveBlending });
  private readonly glowMaterial = new MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.18, depthWrite: false, blending: AdditiveBlending });
  private readonly beamFoe = this.beamMaterial.clone();
  private readonly glowFoe = this.glowMaterial.clone();
  private key = '';
  /** Enemy sources whose creep came on view, their building unseen: kept, so a scout's comings and goings rebuild nothing. */
  private readonly met = new Set<number>();
  /** The zones' discs and the wires' tubes on view, by building and place (see rebuild). */
  private shapes = new Map<string, BufferGeometry>();
  private shape: (k: string, make: () => BufferGeometry) => BufferGeometry = (_k, make) => make();
  /** The sim tick, and the time, the network was last looked for at. */
  private tick = -1;
  private lookedAt = -Infinity;
  /** Materialising buildings: a big pulsing beam from the nearest Obelisk to each, by building id. Each with its own
   * copies of the two lights, faded out while its Obelisk is off the screen (point 581). */
  private readonly warps = new Map<number, Warp>();
  private readonly warpCore = softLight(0xfff6d8);
  private readonly warpGlow = softLight(0xffcf6a);
  /** An Obélisque's own shaft, down from the sky (backlog 547), by building id. */
  private readonly skies = new Map<number, SkyBeam>();
  private readonly skyShaft = skyShaft();
  private readonly skyPool = skyPool();
  private skyAt = 0;
  /** A cone along Y; aimed with lookAt, its top (wide) lands on the building site, its narrow bottom at the Obelisk. */
  private readonly unitBeam = new CylinderGeometry(1, 0.05, 1, 24, 8, true);

  /** `creep`: a Z is playing, its creep readied now, for the warm-up (samples). Without one its board is not painted: a
   * tenth of a second of loading, and up to 22 MB of the graphics chip's memory. */
  constructor(scene: Object3D, private readonly map: GameMap, private readonly fog: DataTexture, creep = true) {
    scene.add(this.root);
    if (creep) this.readyCreep();
    for (const [m, key] of [[this.wireFoe, 'wire'], [this.plugSteelFoe, 'plug-steel'], [this.plugCopperFoe, 'plug-copper'], [this.beamFoe, 'beam'], [this.glowFoe, 'glow']] as const) this.foePatch(m, key);
    for (const m of this.fieldFoes) this.foePatch(m, 'field'); // one program for all the seats
    onPalette(() => [this.fieldMaterials, this.fieldFoes].forEach((l) => l.forEach((m, i) => m.color.setHex(TEAM_COLORS[i]))));
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/connecteur-meshy.glb`).then((gltf) => {
      const model = gltf.scene;
      const foe = model.clone();
      foe.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.material = (o.material as Material).clone();
        this.foePatch(o.material as Material, `connector-${(o.material as Material).name}`);
      });
      this.connector = model;
      this.connectorFoe = foe;
      this.key = ''; // the plugs laid again, as connectors
    }).catch(() => {}); // no model: the sleeves stay
  }

  /** The creep's materials, by seat, and the enemy's. */
  private readyCreep(): void {
    // Faint waves of current rolling out from each building over the traces (aDist: tiles from its centre).
    const tints = TEAM_COLORS.map((c) => new Color(c));
    onPalette(() => tints.forEach((t, i) => t.setHex(TEAM_COLORS[i])));
    const creepPatch = (tint: Color) => (sh: Parameters<Material['onBeforeCompile']>[0]) => {
      sh.uniforms.tint = { value: tint };
      sh.uniforms.time = this.creepTime;
      sh.uniforms.noise = { value: pcbTextures().noise };
      sh.vertexShader = `attribute float aDist;\nattribute float aRim;\nvarying float vDist;\nvarying float vRim;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDist = aDist;\nvRim = aRim;')}`;
      sh.fragmentShader = `uniform vec3 tint;\nuniform float time;\nuniform sampler2D noise;\nvarying float vDist;\nvarying float vRim;\n${sh.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec3 pcb = texture2D(map, vMapUv).rgb; // light taken, light given, what it is (pcb.ts)
          // No part near the rim, only the tracks (what gives light): cut by the fray, a part was left a ragged black blot.
          float part = smoothstep(0.0, 0.1, pcb.b) * (1.0 - smoothstep(0.15, 0.4, pcb.g / max(pcb.b, 0.01)));
          float kept = 1.0 - part * (1.0 - smoothstep(0.8, 1.0, vRim));
          float trace = min(1.0, pcb.b * 2.0) * kept;
          float body = max(0.0, pcb.b * 2.0 - 1.0) * kept;
          diffuseColor.rgb *= pow(mix(0.24, pcb.r, kept), 2.2) * mix(tint, vec3(1.0), max(0.06, body));
          diffuseColor.a *= mix(0.55, 1.0, trace) + 0.12 * body; // the parts lie on it, solid
          vec2 nz = vec2(texture2D(noise, vMapUv * 2.85).r, texture2D(noise, vMapUv * 0.825 + 0.37).g);
          // The rim frays into the ground through noise instead of fading evenly.
          float fray = smoothstep(nz.x - 0.14, nz.x + 0.14, vRim);
          // Grime: the film thins and thickens in patches; the traces keep their ink.
          diffuseColor.a *= fray * mix(mix(0.45, 1.15, nz.y), 1.0, trace);
          diffuseColor.rgb *= mix(0.7, 1.0, nz.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // A dark colour (blue, red) driven harder than a light one, or it lost the neon the cyan had.
          float neon = 2.2 / sqrt(dot(tint, vec3(0.2126, 0.7152, 0.0722)));
          vec3 lit = mix(tint * neon, vec3(1.0), 0.02);
          totalEmissiveRadiance *= pow(pcb.g, 2.2) * lit;
          // Worn traces glow less; waves of current roll out from each building, sharp front outside.
          totalEmissiveRadiance *= fray * mix(0.55, 1.0, smoothstep(0.3, 0.7, nz.y));
          float w = fract(vDist / 6.0 - time * 0.2);
          float band = smoothstep(0.75, 0.97, w) * (1.0 - smoothstep(0.97, 1.0, w));
          totalEmissiveRadiance += lit * smoothstep(0.2, 0.5, pcb.g) * band * 0.3 * fray;`,
        )}`;
      anchorCreep(sh);
    };
    const textures = CREEP_MAT ? matTextures(SMALL ? 1024 : 2048, tileNoise) : null; // now, not at the compile: the first sheet is mended by them
    const matted = (tint: Color) => (sh: Parameters<Material['onBeforeCompile']>[0]) => {
      sh.uniforms.tint = { value: tint };
      sh.uniforms.time = this.creepTime;
      matPatch(sh, textures!);
      anchorCreep(sh);
    };
    this.creepMaterials = TEAM_COLORS.map(creepLook);
    this.creepFoes = TEAM_COLORS.map(creepLook);
    // One program for all the seats: only the tint differs.
    tints.forEach((tint, i) => {
      for (const m of [this.creepMaterials[i], this.creepFoes[i]]) m.onBeforeCompile = (CREEP_MAT ? matted : creepPatch)(tint);
      this.creepMaterials[i].customProgramCacheKey = () => 'creep';
      this.foePatch(this.creepFoes[i], 'creep');
    });
  }

  /** An enemy's material cut away where the fog texture (1 visible, 0.5 explored, 0 never seen) says the player sees
   * nothing now. */
  private foePatch(m: Material, key: string): void {
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      sh.uniforms.fogMap = { value: this.fog };
      sh.uniforms.mapSize = { value: new Vector2(this.map.width, this.map.height) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;\nuniform vec2 mapSize;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFogUv = (modelMatrix * vec4(transformed, 1.0)).xz / mapSize;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;\nuniform sampler2D fogMap;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (texture2D(fogMap, vFogUv).r < 0.9) discard;');
    };
    m.customProgramCacheKey = () => `foe-${key}`;
  }

  /** One hidden mesh per material of the network, the enemy's variants too, for the warm-up to compile their programs
   * and send their textures (render/prewarm.ts): an enemy's creep or beams first seen in play compiled them then. */
  samples(): Object3D[] {
    const g = new PlaneGeometry(0.01, 0.01);
    const list: Object3D[] = [];
    for (const m of Object.values(this).flat()) {
      if (!(m as Material)?.isMaterial) continue;
      const mesh = new Mesh(g, m as Material);
      mesh.userData.keep = true;
      mesh.visible = false;
      list.push(mesh);
    }
    return list;
  }

  /** `highlight`: 'placing' an Isdaris building, 'selected' a power building, or false. `foe`: whether an owner is the
   * viewer's enemy, whose creep and wires show only where the viewer sees now (`visible`, by tile). */
  update(world: World, sees: (e: Entity) => boolean, visible: (tx: number, ty: number) => boolean, highlight: 'placing' | 'selected' | false, foe: (owner: number) => boolean = () => false): void {
    this.foe = foe;
    const t = performance.now() / 1000;
    // The network and the shafts change only with the sim (20 ticks/s): looked for again at a new tick, and every
    // half second besides (the fog revealed while paused); the frames between only animate them.
    const fresh = world.tick !== this.tick || t - this.lookedAt > 0.5;
    if (fresh) {
      this.tick = world.tick;
      this.lookedAt = t;
      readStands(world.entities.values(), sees, this.map);
      // Only the linked network powers anything; a cut-off emitter shows no zone and no beam.
      const all = world.players.flatMap((p) => world.powerNetwork(p.id));
      const nodes = all.filter(sees);
      // An enemy's creep on ground in sight, its source hidden: its zone alone, no wire (it would lead to the source).
      const hidden = all.filter((e) => world.players[e.owner].faction === 'z' && foe(e.owner) && !sees(e) && (this.met.has(e.id) || (creepOnView(e, visible) && !!this.met.add(e.id))));
      // Z buildings outside the network's nodes get a powered link too, so they join the key.
      const fed = [...world.entities.values()].filter((e) => e.def.kind === 'building' && e.buildLeft <= 0 && !(e.def as BuildingDef).power && world.players[e.owner]?.faction === 'z' && sees(e));
      const key = `${networkKey(nodes, fed)}|${networkKey(hidden, [])}`;
      if (key !== this.key) this.rebuild(nodes, hidden, world, fed, key);
    }
    // Selected, a little fainter than while placing (0.95): the ring was too strong on its own (the user's remark, 0.9.177).
    for (const m of [...this.fieldMaterials, ...this.fieldFoes]) m.opacity = highlight === 'placing' ? 0.95 : highlight ? 0.6 : 0.45;
    for (const m of [...this.creepMaterials, ...this.creepFoes]) m.opacity = highlight ? 1 : 0.75;
    // The links between power buildings: as bright as before while placing or selecting one, faint the rest of the time,
    // their glow under the bloom crossing the whole base otherwise (the user's remark, 0.9.182).
    this.beamMaterial.opacity = this.beamFoe.opacity = highlight ? 0.55 + 0.25 * Math.sin(t * 3.1) : 0.16 + 0.05 * Math.sin(t * 3.1);
    this.glowMaterial.opacity = this.glowFoe.opacity = highlight ? 0.18 : 0.05;
    this.creepTime.value = t;
    if (fresh) this.updateWarps(world, sees);
    // Light enough to see the units around and behind it.
    // A third fainter than it was (0.38, 0.2): with the materialisation's own lights it haloed the site (0.9.182).
    this.warpCore.uniforms.opacity.value = 0.27 + 0.08 * Math.sin(t * 9);
    this.warpGlow.uniforms.opacity.value = 0.14 + 0.05 * Math.sin(t * 5.3);
    for (const w of this.warps.values()) {
      w.core.uniforms.opacity.value = this.warpCore.uniforms.opacity.value * Math.max(0, w.fade);
      w.glow.uniforms.opacity.value = this.warpGlow.uniforms.opacity.value * Math.max(0, w.fade);
    }
    this.skyShaft.uniforms.uT.value = this.skyPool.uniforms.uT.value = t % 1000;
    for (const [id, s] of this.skies) if (!s.step(Math.min(0.1, t - this.skyAt))) this.skies.delete(id);
    this.skyAt = t;
  }

  /** The viewer changed sides (Bac à sable): drawn again, the friends' and the foes' colours swapped. */
  reset(): void {
    this.met.clear();
    this.key = '';
    this.lookedAt = -Infinity;
  }

  private updateWarps(world: World, sees: (e: Entity) => boolean): void {
    const at = (e: Entity, up: number) => new Vector3(e.x / FP, heightAt(this.map, e.x / FP, e.y / FP) + up, e.y / FP);
    const live = new Set<number>();
    for (const s of this.skies.values()) s.live = false;
    for (const b of world.entities.values()) {
      if (b.def.kind !== 'building' || !(b.def as BuildingDef).warp || b.buildLeft <= 0 || !sees(b)) continue;
      // Beamed down by a robot out of the zone: no shaft from an Obélisque (équilibreur 24/11).
      if (b.byRobot) continue;
      // A module (an extension's) rises without one either (Adrien, Discord 14/12: « la construction d'un addon ne
      // génère pas l'émission d'un faisceau depuis le sommet d'un Obélisque »).
      if ((b.def as BuildingDef).moduleOf) continue;
      // Nor does the Orbe plasma: nothing on the ground while it is built (point 410, mail d'Adrien du 20/12).
      if (b.type === 'orbe') continue;
      // An Obélisque comes by Projection spatiale, from no other one: its shaft falls from the sky (Adrien 22/12, backlog 547).
      if (b.type === 'obelisque') {
        // Its side's alone: an enemy sees the site by the usual rules, not the shaft, which gave away the bases being
        // taken (Adrien, mail 27/12, backlog 685). A spectator or a replay has no enemy: it shows there.
        if (this.foe(b.owner)) continue;
        const p = at(b, 0);
        const s = this.skies.get(b.id);
        if (s) s.live = true;
        else this.skies.set(b.id, new SkyBeam(this.root.parent!, p.x, p.y, p.z, this.skyShaft, this.skyPool));
        continue;
      }
      let source: Entity | undefined;
      let best = Infinity;
      for (const o of world.entities.values()) {
        if (o === b || o.owner !== b.owner || o.type !== 'obelisque' || o.buildLeft > 0) continue;
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        if (d < best) [source, best] = [o, d];
      }
      // An enemy's shaft would point at an Obelisk hidden in the fog: drawn only while that Obelisk is seen too.
      if (!source || (this.foe(b.owner) && !sees(source))) continue;
      live.add(b.id);
      if (!this.warps.has(b.id)) {
        const g = new Group();
        const from = at(source, BEAM_TOP.obelisque);
        const to = at(b, 0.3);
        const length = from.distanceTo(to);
        const w: Warp = { g, core: this.warpCore.clone(), glow: this.warpGlow.clone(), fade: -1, at: 0 };
        // A wide soft shaft around a bright core, from the Obelisk's tip down onto the site.
        // Narrower than it was (0.5, 1.6): its wide end washed out the building materialising under it.
        for (const [radius, material] of [[0.2, w.core], [0.6, w.glow]] as const) {
          const m = new Mesh(this.unitBeam, material);
          m.scale.set(radius, length, radius);
          m.position.copy(from).add(to).multiplyScalar(0.5);
          m.lookAt(to);
          m.rotateX(Math.PI / 2);
          g.add(m);
        }
        // Shown only while its Obelisk is on the screen or just off it, faded in and out (the user, Discord 23/12:
        // « Ne pas afficher le rayon d'invocation de l'obélisque lorsque la caméra n'a plus l'obélisque dans le champs
        // de visio ou a proximité »). Judged where it is drawn, against the camera drawing it.
        const half = halfOf(source.def as BuildingDef);
        const body = new Box3(at(source, 0).sub(new Vector3(half, 0, half)), from.clone().add(new Vector3(half, 0, half)));
        g.children[0].onBeforeRender = (_r, _s, camera) => {
          const target = inView(camera, body, WARP_NEAR) ? 1 : 0;
          const now = performance.now() / 1000;
          // the first time: as it is, no fade (a beam starting under the camera shows at once, as before)
          w.fade = w.fade < 0 ? target : w.fade + Math.sign(target - w.fade) * Math.min(Math.abs(target - w.fade), Math.min(0.1, now - w.at) / WARP_FADE);
          w.at = now;
        };
        // No column of light where it lands any more: the building materialises there itself (render/materialise.ts).
        this.root.parent?.add(g);
        this.warps.set(b.id, w);
      }
    }
    for (const [id, w] of this.warps) {
      if (live.has(id)) continue;
      w.g.removeFromParent();
      w.core.dispose();
      w.glow.dispose();
      this.warps.delete(id);
    }
  }

  private rebuild(nodes: Entity[], hidden: Entity[], world: World, fed: Entity[], key: string): void {
    const creep = (e: Entity) => world.players[e.owner].faction === 'z';
    this.key = key;
    // The meshes are laid out anew each time; a zone's disc and a wire's tube, draped over the ground point by point,
    // are kept from one time to the next while their buildings stand where they were (a building gained or lost
    // rebuilt every zone and wire of every side on view: 20 ms of one frame, four times that on a phone). The beams
    // are built anew; the plugs share one geometry. Materials are shared.
    const kept = this.shapes;
    this.shapes = new Map();
    for (const m of this.root.children as Mesh[]) if (m.geometry !== this.plugGeometry && !m.userData.kept) m.geometry.dispose();
    this.root.clear();
    const shape = (k: string, make: () => BufferGeometry): BufferGeometry => {
      const g = kept.get(k) ?? this.shapes.get(k) ?? make();
      kept.delete(k);
      this.shapes.set(k, g);
      return g;
    };
    this.shape = shape;
    if (CREEP_MAT)
      for (const owner of new Set([...nodes, ...hidden].filter(creep).map((e) => e.owner))) {
        if (!this.creepMaterials.length) this.readyCreep();
        const zones = [...nodes, ...hidden].filter((e) => e.owner === owner).map((e) => ({ owner, x: e.x / FP, z: e.y / FP, r: (e.def as BuildingDef).power! }));
        const sheet = new Mesh(shape(`mat${owner}:${zones.map((q) => `${q.x},${q.z},${q.r}`).join(';')}`, () => matSheet(this.map, zones)), (this.foe(owner) ? this.creepFoes : this.creepMaterials)[owner]);
        sheet.userData.kept = true;
        sheet.renderOrder = 1;
        sheet.receiveShadow = true;
        this.root.add(sheet);
      }
    for (const e of [...nodes, ...hidden]) {
      if (CREEP_MAT && creep(e)) continue;
      const r = (e.def as BuildingDef).power!;
      // Draped over the ground, so it runs down cliffs and ramps instead of hanging in the air.
      const segments = Math.ceil(r * 4);
      const geo = shape(`${e.id},${e.x},${e.y},${r}`, () => this.zone(e, r, segments, creep(e)));
      if (creep(e) && !this.creepMaterials.length) this.readyCreep();
      const [own, foes] = creep(e) ? [this.creepMaterials, this.creepFoes] : [this.fieldMaterials, this.fieldFoes];
      const disc = new Mesh(geo, (this.foe(e.owner) ? foes : own)[e.owner]);
      disc.userData.kept = true;
      disc.renderOrder = 1;
      disc.receiveShadow = creep(e); // lit and shaded like the ground it lies on
      this.root.add(disc);
    }
    creepNow.zones = [...nodes, ...hidden].filter(creep).map((e) => ({ owner: e.owner, x: e.x / FP, z: e.y / FP, r: (e.def as BuildingDef).power! }));
    creepNow.version++;
    this.links(nodes, fed, creep);
    for (const g of kept.values()) g.dispose();
  }

  /** A zone's disc, draped over the ground. */
  private zone(e: Entity, r: number, segments: number, isCreep: boolean): BufferGeometry {
    {
      const geo = new PlaneGeometry(r * 2, r * 2, segments, segments);
      const pos = geo.getAttribute('position');
      const cx = e.x / FP;
      const cz = e.y / FP;
      for (let i = 0; i < pos.count; i++) {
        const x = cx + pos.getX(i);
        const z = cz - pos.getY(i);
        pos.setXYZ(i, x, heightAt(this.map, x, z) + FILM, z);
      }
      geo.computeBoundingSphere();
      if (isCreep) {
        // World-space UVs, so overlapping zones line up; the rim frays out unevenly into the ground.
        const uv = geo.getAttribute('uv');
        const rim = new Float32Array(pos.count);
        const dist = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          uv.setXY(i, x / PCB_TILE, -z / PCB_TILE);
          rim[i] = creepRim(this.map, { owner: e.owner, x: cx, z: cz, r }, x, z);
          dist[i] = Math.hypot(x - cx, z - cz);
        }
        geo.setAttribute('aRim', new BufferAttribute(rim, 1));
        geo.setAttribute('aDist', new BufferAttribute(dist, 1));
      }
      return geo;
    }
  }

  /** The wires and beams between the buildings. */
  private links(nodes: Entity[], fed: Entity[], creep: (e: Entity) => boolean): void {
    const at = (e: Entity) => new Vector3(e.x / FP, heightAt(this.map, e.x / FP, e.y / FP), e.y / FP);
    // Z: a wire from each node to the nearest node already linked whose creep touches its own, and from every
    // other building to the nearest node whose creep it stands on. A far expansion gets no wire home: nothing
    // across open ground gives it away.
    const radius = (e: Entity) => (e.def as BuildingDef).power! * FP;
    const far = (a: Entity, b: Entity) => Math.hypot(b.x - a.x, b.y - a.y);
    for (const owner of new Set(nodes.filter(creep).map((e) => e.owner))) {
      // A Pod's add-ons hang on its gantry: no wire of their own, nor one between them (the user 20/12: « c'est le
      // tuyau au sol que je veux enlever. Il doit relier le pod au bâtiment central, mais c'est tout »).
      const own = nodes.filter((e) => e.owner === owner && !e.host);
      if (!own.length) continue;
      const linked = [own.find((e) => (e.def as BuildingDef).dropoff) ?? own[0]];
      for (const e of own) if (e !== linked[0]) linked.push(e);
      const nearest = (e: Entity, among: Entity[]) => among.reduce((a, b) => (far(e, b) < far(e, a) ? b : a));
      for (let i = 1; i < linked.length; i++) {
        const touching = linked.slice(0, i).filter((b) => far(linked[i], b) <= radius(linked[i]) + radius(b));
        if (touching.length) this.link(linked[i], nearest(linked[i], touching));
      }
      for (const e of fed) {
        if (e.host) continue; // a Pod's add-on hangs on its Pod's gantry, not on a wire of its own
        const under = own.filter((b) => far(e, b) <= radius(b));
        if (e.owner === owner && under.length) this.link(e, nearest(e, under));
      }
    }
    // Per player, a tree grown from the main buildings: each emitter links to the nearest node already
    // in the network whose zone touches its own.
    for (const owner of new Set(nodes.filter((e) => !creep(e)).map((e) => e.owner))) {
      const own = nodes.filter((e) => e.owner === owner);
      const linked = own.filter((e) => e.type === 'obelisque');
      const rest = own.filter((e) => e.type !== 'obelisque');
      if (!linked.length && rest.length) linked.push(rest.shift()!);
      for (;;) {
        let best: [Entity, Entity, number] | null = null;
        for (const a of rest)
          for (const b of linked) {
            const d = Math.hypot(a.x - b.x, a.y - b.y) / FP;
            const reach = (a.def as BuildingDef).power! + (b.def as BuildingDef).power!;
            if (d <= reach && (!best || d < best[2])) best = [a, b, d];
          }
        if (!best) break;
        this.beam(at(best[0]).add(new Vector3(0, BEAM_TOP[best[0].type] ?? 3, 0)), at(best[1]).add(new Vector3(0, BEAM_TOP[best[1].type] ?? 3, 0)), this.foe(owner));
        linked.push(best[0]);
        rest.splice(rest.indexOf(best[0]), 1);
      }
    }
  }

  /**
   * A route on the ground between two buildings, at right angles and 45° like a circuit trace (a looser
   * curve for the cables), draped over the terrain; its UV runs along it in tiles, for the pulses.
   */
  private link(a: Entity, b: Entity): void {
    const [ax, az, bx, bz] = [a.x / FP, a.y / FP, b.x / FP, b.y / FP];
    const dx = bx - ax;
    const dz = bz - az;
    const diag = Math.min(Math.abs(dx), Math.abs(dz));
    const diagFirst = (a.id + b.id) % 2 === 0;
    const corner = (t: number): [number, number] => [ax + Math.sign(dx) * t, az + Math.sign(dz) * t];
    const knee: [number, number] = diagFirst ? corner(diag) : [bx - Math.sign(dx) * diag, bz - Math.sign(dz) * diag];
    const route: [number, number][] = [[ax, az], knee, [bx, bz]];
    const pts: [number, number][] = [];
    for (let k = 0; k < route.length - 1; k++) {
      const [x0, z0] = route[k];
      const [x1, z1] = route[k + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        // The wire snakes a little instead of keeping a straight line.
        const wave = Math.sin((k + t) * Math.PI * 2 + a.id) * 0.25;
        const len = Math.hypot(x1 - x0, z1 - z0) || 1;
        pts.push([x0 + (x1 - x0) * t + (-(z1 - z0) / len) * wave, z0 + (z1 - z0) * t + ((x1 - x0) / len) * wave]);
      }
    }
    pts.push([bx, bz]);
    // No wire down a cliff: seen from above it reads as a stray line running off to a base below.
    const h = pts.map(([x, z]) => heightAt(this.map, x, z));
    if (h.some((y, i) => i > 0 && Math.abs(y - h[i - 1]) > LEVEL_HEIGHT * 0.5)) return;
    this.wire(a, b, pts);
  }

  /**
   * A real wire lying on the ground between two buildings: a rubber tube that leaves each building through a
   * plug at its edge.
   */
  private wire(a: Entity, b: Entity, pts: [number, number][]): void {
    const foe = this.foe(a.owner);
    // the Nid and the Grand Nid are open: further in, the plug lay in sight on their assembly floor; its plate meets their rim
    const edge = (e: Entity) => (e.type === 'nid' || e.type === 'grandnid' ? 1.78 : ((e.def as BuildingDef).size / 2) * 0.8);
    const out = (x: number, z: number, e: Entity) => Math.hypot(x - e.x / FP, z - e.y / FP) > edge(e);
    const kept = pts.filter(([x, z]) => out(x, z, a) && out(x, z, b));
    if (kept.length < 3) return;
    // Every other sample, so the tube stays smooth; it rests on the ground, a little higher than its radius.
    const radius = 0.07;
    const curve = new CatmullRomCurve3(kept.filter((_, i) => i % 2 === 0 || i === kept.length - 1).map(([x, z]) => new Vector3(x, heightAt(this.map, x, z) + radius + 0.03, z)));
    const length = curve.getLength();
    const geo = this.shape(`w${a.id},${a.x},${a.y},${b.id},${b.x},${b.y}`, () => new TubeGeometry(curve, Math.ceil(length * 4), radius, 6));
    const tube = new Mesh(geo, foe ? this.wireFoe : this.wireMaterial);
    tube.userData.kept = true;
    this.root.add(tube);
    for (const [t, dir, e] of [[0, 1, a], [1, -1, b]] as const) {
      const at = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).multiplyScalar(dir);
      const model = foe ? this.connectorFoe : this.connector;
      if (model) {
        // The connector's plate against the building, its gland on the wire's axis, its boot running into the tube.
        // Its own numbers (z_connecteur.py, in metres): the cable 0.052 thick, its axis 0.116 up and 0.016 to the
        // left (glTF -X), the boot's end 0.40 out from the plate (glTF +Z).
        const s = radius / 0.052;
        const flat = new Vector3(tangent.x, 0, tangent.z).normalize();
        const from = new Vector3(at.x - e.x / FP, 0, at.z - e.y / FP).normalize();
        // sunk in the plinth (zfoot.ts) all of it, straight in: askew, bits of it stuck out of the basalt
        if (inPlinth(this.map, e.type, e.x / FP, e.y / FP, at.x - from.x * 0.4 * s, at.z - from.z * 0.4 * s)) flat.copy(from);
        const one = model.clone();
        one.scale.setScalar(s);
        one.rotation.y = Math.atan2(flat.x, flat.z);
        one.position.copy(at).addScaledVector(flat, -0.4 * s).add(new Vector3(flat.z, 0, -flat.x).multiplyScalar(0.016 * s));
        one.position.y = at.y - 0.116 * s;
        one.userData.kept = true; // its geometry is the model's, never disposed with the tubes
        this.root.add(one);
        continue;
      }
      for (const [r, len, shift, material] of [[radius * 1.7, 0.32, 0.12, foe ? this.plugSteelFoe : this.plugSteel], [radius * 1.95, 0.07, 0.22, foe ? this.plugCopperFoe : this.plugCopper]] as const) {
        const m = new Mesh(this.plugGeometry, material);
        m.scale.set(r, len, r);
        m.position.copy(at).addScaledVector(tangent, shift - 0.12);
        m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tangent);
        this.root.add(m);
      }
    }
  }

  private beam(from: Vector3, to: Vector3, foe: boolean): void {
    const length = from.distanceTo(to);
    // A thin bright core in a wider soft glow.
    for (const [radius, material] of [[0.05, foe ? this.beamFoe : this.beamMaterial], [0.16, foe ? this.glowFoe : this.glowMaterial]] as const) {
      const m = new Mesh(new CylinderGeometry(radius, radius, length, 6, 1, true), material);
      m.position.copy(from).add(to).multiplyScalar(0.5);
      m.lookAt(to);
      m.rotateX(Math.PI / 2);
      this.root.add(m);
    }
  }
}
