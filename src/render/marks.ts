import { AdditiveBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, type Scene, ShaderMaterial, Color, SphereGeometry } from 'three';
import BALANCE from '../balance.json';
import { ABILITIES, FLY_HEIGHT } from '../data';
import { type GameMap, heightAt } from '../map';
import { FP } from '../sim/fixed';
import { type Entity, type World, soars } from '../sim/world';

/** A lasting effect on a unit, as shown: its key (an ability's, for its pictogram), colour, and whether it helps. */
export interface Mark {
  key: string;
  color: number;
  good: boolean;
}

const M = (key: string, color: number, good: boolean): Mark => ({ key, color, good });
const BOOST = M('stimulant', 0xff5a3a, true);
const INVULN = M('invuln', 0xfff6c0, true);

/**
 * What lasts on this entity now and has no look of its own yet, the strongest first (at most a few are drawn): a badge
 * stands in for it until it does. The Humans' spells drawn their own way (render/effects.ts, Effects.lasting) have none:
 * Peau de roc, Régénérant, Gaz euphorisants, the Belluaire's Camouflage, poison, Napalm, mines, the Réservoir's fuse,
 * the Cadavre réanimé; nor the Isdaris' (Effects.isSpells, see-through bodies: units.ts): Choc mental, Double, Manteau,
 * Sphère de renvoi, Déphasage; nor the Gods' (Effects.godSpells): Courroux, Cri de guerre, Soumission, Voile, Nuée,
 * Forme de statue, Jet de sable, Lumière ardente, Amon-Râ, Glace, the auras and the Tempête de sable; nor the Z's (Effects.zSpells): Gravité alourdie, Nuage de nanites, Gel électronique, Balise de
 * vacarme, Impulsion magnétique, Canon IEM, the invisibility and repair kits.
 */
export function marksOf(e: Entity): Mark[] {
  const out: Mark[] = [];
  if (e.invuln > 0 && e.def.kind === 'unit') out.push(INVULN);
  if (e.boost > 0) out.push(BOOST);
  return out;
}

/** Zones that last on the ground: their centre, reach (tiles) and colour. */
function zones(world: World, seen: (x: number, y: number) => boolean, put: (x: number, z: number, r: number, color: number) => void): void {
  for (const z of world.clouds) if (z.hits > 0 && seen(z.x, z.y)) put(z.x / FP, z.y / FP, z.r / FP, 0x8aff4a);
  // Zones revealed for a while (Observation céleste, balises, Observatoire…): their reach in tiles, the Forge's by default.
  for (const z of world.scans) if (z.left > 0 && world.players[z.owner]?.faction !== 'isdaris' && seen(z.x, z.y)) put(z.x / FP, z.y / FP, z.radius ?? BALANCE.rules.observation.radius, 0xfff0c0);
  for (const e of world.entities.values()) {
    if (e.hp <= 0 || !seen(e.x, e.y)) continue;
    if (e.gravity > 0) put(e.x / FP, e.y / FP, BALANCE.abilities.gravite.radius, 0xa07aff);
  }
}

/**
 * Équilibreur 01/12, seen by all: the Drone protecteur's zone (a dome of hologram, the user's pick 2026-12-02), and the
 * Feu circulaire's round a Baliste plasma or a Chasseur Discobole (1.5 from its edge, as the sim measures it: a crown of
 * flames, the same day); their centre and reach (tiles).
 */
function auras(world: World, seen: (x: number, y: number) => boolean, alpha: number, dome: (x: number, z: number, r: number) => void, fire: (x: number, z: number, r: number, seed: number) => void): void {
  for (const e of world.entities.values()) {
    if (e.hp <= 0 || e.inside || !seen(e.x, e.y)) continue;
    const [x, z] = [(e.px + (e.x - e.px) * alpha) / FP, (e.py + (e.y - e.py) * alpha) / FP];
    if (e.type === 'droneprotecteur') dome(x, z, ABILITIES.protection.radius!);
    else if ((e.type === 'baliste' || e.type === 'discobole') && e.owner >= 0 && world.level(e.owner, 'feucirculaire') > 0) fire(x, z, e.radius / FP + ABILITIES.feucirculaire.radius!, e.id);
  }
}

const MAX_FLAMES = 1500;
/** Flames round a Feu circulaire: one every this many tiles of its rim. */
const FLAME_GAP = 0.5;
const MAX_DOMES = 60;

const MAX_RINGS = 600;
const MAX_SHELLS = 300;
/** Rings drawn under a unit, its marks one inside the other. */
const PER_UNIT = 3;

/**
 * Lasting effects, shown while they last: a coloured ring on the ground under the unit (style a and c), a sheath of
 * light round it (style b), and a circle at the reach of a zone (every style). Two instanced meshes, two draw calls
 * whatever the number. Render only: it reads the world, never changes it.
 */
export class Marks {
  private readonly rings: InstancedMesh;
  private readonly shells: InstancedMesh;
  private readonly ringLook: InstancedBufferAttribute;
  private readonly ringShape: InstancedBufferAttribute;
  private readonly shellLook: InstancedBufferAttribute;
  private readonly flames: InstancedMesh;
  private readonly flameLook: InstancedBufferAttribute;
  private readonly domes: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly c = new Color();
  private readonly time = { value: 0 };

  constructor(scene: Scene, private readonly map: GameMap, private readonly style: string) {
    const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.ringLook = new InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4).setUsage(DynamicDrawUsage);
    this.ringShape = new InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4).setUsage(DynamicDrawUsage);
    flat.setAttribute('aLook', this.ringLook);
    flat.setAttribute('aShape', this.ringShape);
    this.rings = new InstancedMesh(
      flat,
      new ShaderMaterial({
        uniforms: { time: this.time },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 aLook;
          attribute vec4 aShape; // edge width (share of the radius), fill, dashes, phase
          varying vec2 vUv;
          varying vec4 vLook;
          varying vec4 vShape;
          void main() {
            vUv = position.xz;
            vLook = aLook;
            vShape = aShape;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time;
          varying vec2 vUv;
          varying vec4 vLook;
          varying vec4 vShape;
          void main() {
            float r = length(vUv);
            if (r > 1.0) discard;
            float w = vShape.x;
            float edge = smoothstep(1.0 - w, 1.0 - w * 0.4, r) * (1.0 - smoothstep(1.0 - w * 0.25, 1.0, r));
            if (vShape.z > 0.0) {
              // Dashes turning slowly round the ring.
              float a = atan(vUv.y, vUv.x) / 6.2832 + time * 0.08 + vShape.w;
              edge *= step(0.4, fract(a * vShape.z));
            }
            float pulse = 0.8 + 0.2 * sin(time * 3.0 + vShape.w * 6.2832);
            float fill = vShape.y * smoothstep(0.0, 1.0, r);
            float k = (edge + fill) * pulse * vLook.a;
            gl_FragColor = vec4(vLook.rgb * k, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      MAX_RINGS,
    );
    const tube = new CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0);
    this.shellLook = new InstancedBufferAttribute(new Float32Array(MAX_SHELLS * 4), 4).setUsage(DynamicDrawUsage);
    tube.setAttribute('aLook', this.shellLook);
    this.shells = new InstancedMesh(
      tube,
      new ShaderMaterial({
        uniforms: { time: this.time },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 aLook;
          varying vec2 vUv;
          varying vec4 vLook;
          void main() {
            vUv = uv;
            vLook = aLook;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time;
          varying vec2 vUv;
          varying vec4 vLook;
          void main() {
            // Brightest at the foot, fading up; bands of light rising.
            float h = vUv.y;
            float bands = 0.55 + 0.45 * sin(h * 16.0 - time * 5.0 + vUv.x * 6.2832 * 2.0);
            float k = pow(1.0 - h, 1.6) * bands * vLook.a + smoothstep(0.12, 0.0, h) * 0.6 * vLook.a;
            gl_FragColor = vec4(vLook.rgb * k, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      MAX_SHELLS,
    );
    // Flames: upright quads turned to the camera, each a tongue of fire drawn in the shader (rising noise in a teardrop),
    // flickering on its own seed. One draw call for all of them.
    const quad = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.flameLook = new InstancedBufferAttribute(new Float32Array(MAX_FLAMES * 4), 4).setUsage(DynamicDrawUsage);
    quad.setAttribute('aFlame', this.flameLook);
    this.flames = new InstancedMesh(
      quad,
      new ShaderMaterial({
        uniforms: { time: this.time },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float time;
          attribute vec4 aFlame; // seed, height, width, strength
          varying vec2 vUv;
          varying vec2 vSeed;
          void main() {
            vUv = vec2(position.x, position.y);
            vSeed = aFlame.xw;
            vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            float h = aFlame.y * (0.8 + 0.25 * sin(time * 7.0 + aFlame.x * 13.0) + 0.12 * sin(time * 11.3 + aFlame.x * 5.0));
            // The tip sways: more the higher on the tongue.
            float sway = 0.12 * position.y * position.y * sin(time * 4.0 + aFlame.x * 9.0);
            vec3 p = base + right * (position.x * aFlame.z + sway) + vec3(0.0, position.y * h, 0.0);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time;
          varying vec2 vUv;
          varying vec2 vSeed;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {
            float y = vUv.y;
            // Noise rising through the tongue, two octaves.
            vec2 q = vec2(vUv.x * 3.0 + vSeed.x * 7.0, y * 2.2 - time * 2.6 + vSeed.x * 3.0);
            float n = noise(q) * 0.65 + noise(q * 2.3 + 4.0) * 0.35;
            // A teardrop, narrowing to the tip, its edge eaten by the noise more as it rises.
            float width = 0.5 * (1.0 - y) * (0.55 + 0.45 * smoothstep(0.0, 0.25, y));
            float body = width - abs(vUv.x) - (n - 0.5) * 0.35 * (0.3 + y);
            float k = smoothstep(0.0, 0.12, body) * smoothstep(1.0, 0.55, y + (n - 0.5) * 0.3);
            if (k <= 0.001) discard;
            // White-yellow at the heart and foot, orange, red at the edges and the tips.
            float heat = clamp(body * 2.2 + (1.0 - y) * 0.25, 0.0, 1.0);
            vec3 col = mix(vec3(0.75, 0.1, 0.02), vec3(1.0, 0.42, 0.04), smoothstep(0.05, 0.45, heat));
            col = mix(col, vec3(1.0, 0.78, 0.3), smoothstep(0.65, 1.0, heat));
            // Drawn over the ground, not added to it: the sand would wash it pale.
            gl_FragColor = vec4(col * 1.25, k * vSeed.y);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      MAX_FLAMES,
    );
    // The Drone protecteur's dome: a half sphere of hologram, a bright rim where it turns away (fresnel), scan lines
    // climbing it, a band sweeping up, a light flicker. One draw call for all of them.
    const half = new SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    this.domes = new InstancedMesh(
      half,
      new ShaderMaterial({
        uniforms: { time: this.time },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec3 vN;
          varying float vH;
          varying float vY;
          void main() {
            vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vN = normalize((viewMatrix * modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
            vH = position.y;
            vY = world.y;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform float time;
          varying vec3 vN;
          varying float vH;
          varying float vY;
          void main() {
            vec3 n = normalize(vN);
            float rim = pow(1.0 - abs(n.z), 2.2);
            float lines = smoothstep(0.75, 1.0, sin(vY * 22.0 - time * 3.0) * 0.5 + 0.5) * 0.25;
            float sweep = exp(-pow((vH - fract(time * 0.35)) * 9.0, 2.0)) * 0.45;
            float foot = smoothstep(0.12, 0.0, vH) * 0.5;
            float flicker = 0.88 + 0.12 * sin(time * 31.0) * sin(time * 7.3);
            float back = gl_FrontFacing ? 1.0 : 0.45;
            float k = (0.04 + 0.55 * rim + lines + sweep + foot) * flicker * back * 0.55;
            gl_FragColor = vec4(vec3(0.3, 0.8, 1.0) * k, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      MAX_DOMES,
    );
    for (const mesh of [this.rings, this.shells, this.flames, this.domes]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = 2;
      scene.add(mesh);
    }
  }

  /** Lays out this frame's marks: units' (those seen) and zones'. */
  update(world: World, sees: (e: Entity) => boolean, seen: (x: number, y: number) => boolean, alpha: number, dt: number): void {
    this.time.value += dt;
    if (this.style === 'avant' || this.style === 'aucun') return;
    let rings = 0;
    let shells = 0;
    const ring = (x: number, y: number, z: number, r: number, color: number, a: number, edge: number, fill: number, dashes: number, phase: number) => {
      if (rings >= MAX_RINGS) return;
      this.m.makeScale(r, 1, r).setPosition(x, y, z);
      this.rings.setMatrixAt(rings, this.m);
      this.c.set(color);
      this.ringLook.setXYZW(rings, this.c.r, this.c.g, this.c.b, a);
      this.ringShape.setXYZW(rings, edge, fill, dashes, phase);
      rings++;
    };
    zones(world, seen, (x, z, r, color) => ring(x, heightAt(this.map, x, z) + 0.06, z, r, color, 0.9, Math.min(0.5, 0.18 / r), 0.12, Math.round(r * 3), 0));
    let flames = 0;
    let domes = 0;
    auras(
      world,
      seen,
      alpha,
      (x, z, r) => {
        if (domes >= MAX_DOMES) return;
        // Low, so the fight inside stays in sight; a thin ring at its foot, read from straight above.
        this.m.makeScale(r, r * 0.55, r).setPosition(x, heightAt(this.map, x, z), z);
        this.domes.setMatrixAt(domes++, this.m);
        ring(x, heightAt(this.map, x, z) + 0.06, z, r, 0x8fd8ff, 0.6, Math.min(0.5, 0.12 / r), 0.05, 0, 0);
      },
      (x, z, r, seed) => {
        const n = Math.max(8, Math.round((Math.PI * 2 * r) / FLAME_GAP));
        for (let i = 0; i < n && flames < MAX_FLAMES; i++) {
          const a = (i / n) * Math.PI * 2 + seed;
          const [fx, fz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
          const s = (seed * 7.13 + i * 1.618) % 1;
          this.m.makeTranslation(fx, heightAt(this.map, fx, fz) - 0.02, fz);
          this.flames.setMatrixAt(flames, this.m);
          this.flameLook.setXYZW(flames++, s, 0.8 + 0.45 * ((i * 0.37) % 1), 0.7, 0.9);
        }
      },
    );
    this.flames.count = flames;
    this.domes.count = domes;
    if (flames) this.flameLook.needsUpdate = this.flames.instanceMatrix.needsUpdate = true;
    if (domes) this.domes.instanceMatrix.needsUpdate = true;
    for (const e of world.entities.values()) {
      if (e.def.kind === 'resource' || e.inside || e.hp <= 0) continue;
      // Canon IEM: a translucent green shell round what it took, while it holds it (the user's pick, 2026-11-23).
      if (e.seizedLeft > 0 && shells < MAX_SHELLS && sees(e)) {
        const x = (e.px + (e.x - e.px) * alpha) / FP;
        const z = (e.py + (e.y - e.py) * alpha) / FP;
        const r = (e.radius / FP) * 1.5 + 0.3;
        this.m.makeScale(r, 0.9 + r * 0.8, r).setPosition(x, heightAt(this.map, x, z) + (soars(e) ? FLY_HEIGHT : 0), z);
        this.shells.setMatrixAt(shells, this.m);
        this.c.set(0x8cff5a);
        this.shellLook.setXYZW(shells++, this.c.r, this.c.g, this.c.b, 0.75);
      }
      const marks = marksOf(e);
      if (!marks.length || !sees(e)) continue;
      const x = (e.px + (e.x - e.px) * alpha) / FP;
      const z = (e.py + (e.y - e.py) * alpha) / FP;
      const ground = heightAt(this.map, x, z);
      const y = ground + (soars(e) ? FLY_HEIGHT : 0);
      const size = e.def.kind === 'building' ? (e.def as { size: number }).size * 0.6 : e.radius / FP;
      const phase = (e.id % 17) / 17;
      for (const [i, mk] of marks.slice(0, PER_UNIT).entries()) {
        if (this.style === 'b') {
          if (shells >= MAX_SHELLS) continue;
          const r = size + 0.12 + i * 0.1;
          this.m.makeScale(r, 0.9 + size * 0.8, r).setPosition(x, y, z);
          this.shells.setMatrixAt(shells, this.m);
          this.c.set(mk.color);
          this.shellLook.setXYZW(shells, this.c.r, this.c.g, this.c.b, 0.55);
          shells++;
          // And a thin ring at its foot, so it reads from straight above too.
          ring(x, ground + 0.05, z, r, mk.color, 0.9, 0.12, 0, 0, phase);
        } else {
          // Rings under the unit, one inside the other; a harmful one dashed, a helpful one whole.
          const r = size + 0.3 + i * 0.16;
          ring(x, ground + 0.05 + i * 0.002, z, r, mk.color, this.style === 'c' ? 0.75 : 1.1, 0.22, 0.18, mk.good ? 0 : 6, phase + i * 0.3);
        }
      }
    }
    this.rings.count = rings;
    this.shells.count = shells;
    if (rings) this.ringLook.needsUpdate = this.ringShape.needsUpdate = this.rings.instanceMatrix.needsUpdate = true;
    if (shells) this.shellLook.needsUpdate = this.shells.instanceMatrix.needsUpdate = true;
  }
}
