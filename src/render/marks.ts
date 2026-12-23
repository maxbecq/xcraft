import { AdditiveBlending, ClampToEdgeWrapping, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, type Scene, ShaderMaterial, Color, SphereGeometry } from 'three';
import BALANCE from '../balance.json';
import { ABILITIES } from '../data';
import { type GameMap, airLift, heightAt } from '../map';
import { FP } from '../sim/fixed';
import { type Entity, type World, soars } from '../sim/world';
import { BEACON_FLYING } from './effects';
import { picture } from './textures';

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
  // A leaping Nain has none (Adrien 22/12), nor the Transporteur: its Boost shows by its engines' wakes (render/wake.ts, backlog 549).
  if (e.boost > 0 && e.type !== 'nain' && e.type !== 'transporteur') out.push(BOOST);
  return out;
}

/** Zones that last on the ground: their centre, reach (tiles) and colour. */
function zones(world: World, seen: (x: number, y: number) => boolean, put: (x: number, z: number, r: number, color: number) => void): void {
  // (Explosif toxique's cloud has no ring: the user 07/12, « pas besoin du cercle au sol »; its fog says where it is.)
  // Zones revealed for a while (Observation céleste, balises, Observatoire…): their reach in tiles, the Forge's by default.
  // (A Z player's Balise de révélation has none: its LCD's rim says where it is, the user 07/12: « retirer le cercle pointillé ».
  // Nor the Humans' Observation céleste: its sky chart's limb is its edge, no dashed ring nor pale disc under it.)
  for (const z of world.scans) if (z.left > 0 && !BEACON_FLYING.has(`${z.x},${z.y}`) && !['isdaris', 'z', 'humains'].includes(world.players[z.owner]?.faction ?? '') && seen(z.x, z.y)) put(z.x / FP, z.y / FP, z.radius ?? BALANCE.rules.observation.radius, world.players[z.owner]?.faction === 'z' ? 0x4c8a3a : 0xfff0c0);
  // (Nor the Gravité alourdie: its dotted green rings going out of the socle say where it reaches, the user 07/12.)
}

/**
 * Équilibreur 01/12, seen by all: the Drone protecteur's zone (a dome of hologram, the user's pick 2026-12-02), and the
 * Feu circulaire's round a Baliste plasma or a Chasseur Discobole (1.5 from its edge, as the sim measures it: a wall of
 * fire, the user's pick 2026-12-02); their centre and reach (tiles).
 */
function auras(world: World, seen: (x: number, y: number) => boolean, alpha: number, dome: (x: number, z: number, r: number) => void, fire: (x: number, z: number, r: number, seed: number) => void): void {
  for (const e of world.entities.values()) {
    if (e.hp <= 0 || e.inside || !seen(e.x, e.y)) continue;
    const [x, z] = [(e.px + (e.x - e.px) * alpha) / FP, (e.py + (e.y - e.py) * alpha) / FP];
    if (e.dome > 0) dome(x, z, ABILITIES.zoneprotection.radius!);
    else if (e.type === 'discobole' && e.owner >= 0 && world.level(e.owner, 'feucirculaire') > 0) fire(x, z, e.radius / FP + ABILITIES.feucirculaire.radius!, e.id);
  }
}

/** Feu circulaire walls at most, and how high (tiles). */
const MAX_FLAMES = 120;
const FIRE_HEIGHT = 1.5;
/** Tiles of rim one copy of the fire's picture covers. */
const FIRE_SPAN = 2.6;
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
    // Feu circulaire: one wall of blue fire round each, an open cylinder (the user, 2026-12-02: one continuous fire,
    // then blue, from a picture, with a halo). Its picture is a seamless strip of real blue flames (public/textures/
    // feu-bleu.jpg, OpenAI gpt-image-2), wrapped round the ring a whole number of times; noise rising through it bends
    // and flickers it, a blurred read of it glows round the flames, and it is added half over the ground, half laid on
    // it, so it lights the sand. One draw call.
    const wall = new CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
    this.flameLook = new InstancedBufferAttribute(new Float32Array(MAX_FLAMES * 2), 2).setUsage(DynamicDrawUsage);
    wall.setAttribute('aFire', this.flameLook);
    const strip = picture('feu-bleu', true);
    strip.wrapT = ClampToEdgeWrapping; // round the ring it repeats; up the wall it must not
    this.flames = new InstancedMesh(
      wall,
      new ShaderMaterial({
        uniforms: { time: this.time, strip: { value: strip } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        premultipliedAlpha: true,
        vertexShader: /* glsl */ `
          attribute vec2 aFire; // seed, times the picture goes round
          varying vec2 vUv;
          varying float vSeed;
          void main() {
            vUv = vec2(uv.x * aFire.y, uv.y);
            vSeed = aFire.x;
            gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time;
          uniform sampler2D strip;
          varying vec2 vUv;
          varying float vSeed;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {
            float t = time;
            // Noise rising through the fire bends the flames sideways and up, more at their tips.
            vec2 q = vec2(vUv.x * 4.0 + vSeed * 9.0, vUv.y * 3.0 - t * 2.2);
            vec2 bend = (vec2(noise(q), noise(q + 5.2)) - 0.5) * vec2(0.08, 0.12) * (0.3 + vUv.y);
            // Their height breathes along the ring.
            float tall = 0.85 + 0.25 * noise(vec2(vUv.x * 2.0 + vSeed * 3.0, t * 0.8));
            vec2 uv = vec2(vUv.x + bend.x, vUv.y / tall + bend.y);
            vec3 c = texture2D(strip, uv).rgb;
            // A second read, drifting the other way, so it never looks still.
            c = max(c, 0.7 * texture2D(strip, vec2(-vUv.x * 1.3 + vSeed + t * 0.03, uv.y * 1.08)).rgb);
            // The halo: a blurred read of the flames, glowing round them.
            vec3 halo = texture2D(strip, vec2(vUv.x, vUv.y / tall * 0.9), 4.0).rgb * 0.8;
            vec3 col = c * 1.25 + halo;
            float a = clamp(max(c.r, max(c.g, c.b)) * 1.5, 0.0, 1.0);
            if (a + halo.b <= 0.01) discard;
            // Half added (it lights the sand round it), half laid over (it still reads on bright sand).
            gl_FragColor = vec4(col, a * 0.6);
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
            float k = (0.04 + 0.55 * rim + lines + sweep + foot) * flicker * back * 0.32; // point 305: dimmer, for legibility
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
        if (flames >= MAX_FLAMES) return;
        const y = heightAt(this.map, x, z);
        this.m.makeScale(r, FIRE_HEIGHT, r).setPosition(x, y - 0.05, z);
        this.flames.setMatrixAt(flames, this.m);
        this.flameLook.setXY(flames++, (seed * 0.618) % 1, Math.max(3, Math.round((Math.PI * 2 * r) / FIRE_SPAN)));
        // Its blue halo on the ground, wide and soft.
        ring(x, y + 0.06, z, r, 0x3f8cff, 0.55, Math.min(0.6, 0.6 / r), 0.12, 0, 0);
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
        this.m.makeScale(r, 0.9 + r * 0.8, r).setPosition(x, heightAt(this.map, x, z) + (soars(e) ? airLift(this.map, x, z) : 0), z);
        this.shells.setMatrixAt(shells, this.m);
        this.c.set(0x8cff5a);
        this.shellLook.setXYZW(shells++, this.c.r, this.c.g, this.c.b, 0.75);
      }
      const marks = marksOf(e);
      if (!marks.length || !sees(e)) continue;
      const x = (e.px + (e.x - e.px) * alpha) / FP;
      const z = (e.py + (e.y - e.py) * alpha) / FP;
      const ground = heightAt(this.map, x, z);
      const y = ground + (soars(e) ? airLift(this.map, x, z) : 0);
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
