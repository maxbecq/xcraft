import { AdditiveBlending, BufferAttribute, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D, type Scene, SkinnedMesh, Sprite, SpriteMaterial, SRGBColorSpace, type Texture, Vector3 } from 'three';
import { veinTime } from './models';
import { RIGS } from './godrig';

/** Thor's hammer shaft, from his fist to the head (model frame, as made: tools/meshy/thornouveau.py, held upright). */
export const THOR_SHAFT = new Vector3(0, 1, 0);
/** How far the hammer's head reaches down the shaft from its far end (model units, measured on its mesh). */
export const THOR_HEAD_LENGTH = 0.45;
/** Low quality (mobile): the rim alone, no veins (main.ts sets it from the quality). */
export const hammerLite = { value: false };
/** How white-hot the hammer's head is (0 to some 1.5): his Courroux charged, and its blow landing (render/effects.ts).
 * shortcut: one value for every Thor on screen; a per-model uniform if two charged Thors must differ. */
export const hammerWhite = { value: 0 };

/**
 * Marks the head of Thor's hammer on its mesh, once (models.ts, as loaded): how far along the shaft each vertex lies,
 * 0 on the shaft to 1 on the head (aHead), for its aura (hammerAura).
 */
export function hammerHead(scene: Object3D): void {
  let hammer: SkinnedMesh | undefined;
  scene.traverse((o) => void (!hammer && (o as SkinnedMesh).isSkinnedMesh && o.name.startsWith('marteau') && (hammer = o as SkinnedMesh)));
  const grip = RIGS.thor?.grip;
  if (!hammer || !grip) return;
  const pos = hammer.geometry.getAttribute('position');
  const g = new Vector3(...grip);
  const p = new Vector3();
  const along = new Float32Array(pos.count);
  let far = -Infinity;
  for (let i = 0; i < pos.count; i++) far = Math.max(far, (along[i] = p.fromBufferAttribute(pos, i).sub(g).dot(THOR_SHAFT)));
  const head = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) head[i] = Math.min(1, Math.max(0, (along[i] - (far - THOR_HEAD_LENGTH - 0.05)) / 0.12));
  hammer.geometry.setAttribute('aHead', new BufferAttribute(head, 1));
}

/** Value noise, eased and straight: the aura's arcs of lightning are drawn from them. */
const VEINS = `float hHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1, 0, 0)), f.x), mix(hHash(i + vec3(0, 1, 0)), hHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hHash(i + vec3(0, 0, 1)), hHash(i + vec3(1, 0, 1)), f.x), mix(hHash(i + vec3(0, 1, 1)), hHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// The same noise without its easing: straight between its lattice points, so a line warped by it bends in kinks.
float hLin(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1, 0, 0)), f.x), mix(hHash(i + vec3(0, 1, 0)), hHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hHash(i + vec3(0, 0, 1)), hHash(i + vec3(1, 0, 1)), f.x), mix(hHash(i + vec3(0, 1, 1)), hHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/** How far the aura's shell stands off the head's surface (model units: some 5 % of the head's width). */
const SHELL_PUSH = 0.02; // (0.045: a pale envelope round the light grey head, read as ice, the vigie 10/12)

let shellMaterial: MeshBasicMaterial | undefined;

/**
 * The aura's shell (v6, the user 05/12: the head must stay steel, the effects round it): the head's own skinned mesh
 * pushed a little out along its normals, added over it: nothing where it faces the view (the steel shows through),
 * an electric blue rim at its edges and a few short arcs of lightning leaping over it in jolts.
 */
function shell(): MeshBasicMaterial {
  if (shellMaterial) return shellMaterial;
  const m = new MeshBasicMaterial({ blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.uniforms.hammerLite = hammerLite;
    shader.uniforms.hammerWhite = hammerWhite;
    shader.vertexShader = `attribute float aHead;\nvarying float vHeadS;\nvarying vec3 vP;\nvarying vec3 vN;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // objectNormal: skinned already (skinnormal_vertex comes first).
      transformed += normalize(objectNormal) * ${SHELL_PUSH.toFixed(3)} * aHead;
      vHeadS = aHead;
      vP = position;
      vN = normalize(normalMatrix * objectNormal);`,
    );
    shader.fragmentShader = `uniform float veinTime;\nuniform bool hammerLite;\nuniform float hammerWhite;\nvarying float vHeadS;\nvarying vec3 vP;\nvarying vec3 vN;\n${VEINS}\n${shader.fragmentShader}`.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      if (vHeadS < 0.02) discard;
      float t = veinTime;
      // The camera is orthographic: its view along z in view space.
      // (a thin rim: wide and bright over the light grey steel it read as glass, as ice, the vigie 10/12)
      // (still milky on its edges against the grey: narrower and bluer, the user 10/12)
      float rim = pow(1.0 - clamp(abs(normalize(vN).z), 0.0, 1.0), 6.0);
      float breath = 0.85 + 0.15 * sin(t * 2.6) + 0.06 * sin(t * 7.1);
      vec3 c = vec3(0.12, 0.38, 1.0) * rim * 0.45 * breath;
      if (!hammerLite) {
        // v7 (the user 05/12: fluid, not electric): a few short arcs, sharp and kinked, white-blue at heart, blue at
        // their edges; v8 (not intermittent): always there, drifting and redrawn without a break, never blinking.
        vec3 q = vP * 6.0 + vec3(t * 1.3, -t * 0.9, t * 1.1);
        // Bent in kinks by a straight-line noise: zigzags, not smooth curves (the kinks crawl too).
        q += (vec3(hLin(q * 3.0 + t * 0.7), hLin(q * 3.0 + 7.3 - t * 0.6), hLin(q * 3.0 + 13.1 + t * 0.5)) - 0.5) * 0.45;
        float r = 1.0 - abs(2.0 * hNoise(q) - 1.0);
        float edge = smoothstep(0.96, 0.975, r);
        float core = smoothstep(0.985, 0.993, r);
        // Few at once: only where a coarse noise, drifting slowly, lets them; eased in and out, no popping.
        float there = smoothstep(0.5, 0.62, hNoise(vP * 2.4 + vec3(0.0, t * 0.8, t * 0.5)));
        c += (vec3(0.25, 0.55, 1.2) * edge + vec3(0.9, 0.95, 1.0) * core * 1.8) * there * (0.7 + 0.6 * rim);
      }
      c += vec3(0.8, 0.9, 1.0) * hammerWhite * (0.5 + 1.2 * rim);
      gl_FragColor = vec4(c * vHeadS, 1.0);`,
    );
  };
  m.customProgramCacheKey = () => 'thorhammer-shell';
  return (shellMaterial = m);
}

/**
 * The aura of electricity on Thor's hammer (v6): its head's steel untouched, a shell of light just off its surface
 * (shell), one draw more a Thor, on the same skeleton so it follows every swing (models.ts model, per copy).
 */
export function hammerAura(g: Object3D): void {
  let hammer: SkinnedMesh | undefined;
  g.traverse((o) => void (!hammer && (o as SkinnedMesh).isSkinnedMesh && o.name.startsWith('marteau') && (hammer = o as SkinnedMesh)));
  if (!hammer || !hammer.parent || !hammer.geometry.getAttribute('aHead')) return;
  const aura = new SkinnedMesh(hammer.geometry, shell());
  aura.name = 'aura-marteau';
  aura.position.copy(hammer.position);
  aura.quaternion.copy(hammer.quaternion);
  aura.scale.copy(hammer.scale);
  aura.bindMode = hammer.bindMode; // the rig's skins are detached (godrig): bound the same, it sits where the hammer is
  aura.bind(hammer.skeleton, hammer.bindMatrix);
  aura.frustumCulled = false;
  aura.renderOrder = 3;
  hammer.parent.add(aura);
}

/** The strike's burst: its flash (s, a frame or two), its ring of electricity opening and dying (s). */
const FLASH_S = 0.04;
const RING_S = 1.1;
/** Its echo, a softer ring following it out (s late). */
const ECHO_S = 0.14;

type Bloom = { halo: Sprite; seen: boolean };
type Burst = { ring: Mesh; echo: Mesh; glow: Mesh; flash: Sprite; size: number; age: number };

/** A soft round glow, white at its heart, blue out to nothing: the hammer's bloom, the strike's flash. */
function haloTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(235,245,255,1)');
  g.addColorStop(0.18, 'rgba(150,200,255,0.7)');
  g.addColorStop(0.5, 'rgba(60,120,255,0.22)');
  g.addColorStop(1, 'rgba(30,70,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A soft blue light on the ground, brightest at its rim: the ring's glow, spreading with it. */
function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(60,120,255,0.25)');
  g.addColorStop(0.55, 'rgba(80,150,255,0.45)');
  g.addColorStop(0.72, 'rgba(140,200,255,0.9)');
  g.addColorStop(0.84, 'rgba(70,130,255,0.35)');
  g.addColorStop(1, 'rgba(40,90,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A ring of electricity, jagged, blue with a white thread in it, a few short forks off it: the strike on the ground. */
function ringTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const at = (a: number, r: number): [number, number] => [128 + Math.cos(a) * r, 128 + Math.sin(a) * r];
  const path: [number, number][] = [];
  for (let k = 0; k <= 72; k++) path.push(at((k / 72) * Math.PI * 2, k === 72 ? 0 : 100 + (Math.random() - 0.5) * 14));
  path[72] = path[0];
  const forks: [number, number][][] = [];
  for (let k = 0; k < 7; k++) {
    const a = Math.random() * Math.PI * 2;
    forks.push([at(a, 100), at(a + (Math.random() - 0.5) * 0.15, 109 + Math.random() * 6), at(a + (Math.random() - 0.5) * 0.2, 116 + Math.random() * 8)]);
  }
  const stroke = (pts: [number, number][], width: number, color: string, blur: number) => {
    ctx.beginPath();
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.shadowColor = 'rgba(80,150,255,1)';
    ctx.shadowBlur = blur;
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  for (const pts of [path, ...forks]) stroke(pts, 5, 'rgba(90,160,255,0.9)', 14);
  for (const pts of [path, ...forks]) stroke(pts, 1.6, 'rgba(240,248,255,1)', 4);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * A ring of the strike, alive along its round (v8, the user 05/12): its light uneven and ever changing, brighter
 * stretches running round it, weaker ones fading and lighting again (an angular noise, moving). Its time is its age.
 */
function living(m: MeshBasicMaterial, seed: number): MeshBasicMaterial {
  const time = { value: 0 };
  m.userData.time = time;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.ringTime = time;
    shader.uniforms.ringSeed = { value: seed };
    shader.vertexShader = `varying vec2 vRing;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = uv - 0.5;');
    shader.fragmentShader = `uniform float ringTime;\nuniform float ringSeed;\nvarying vec2 vRing;\n${VEINS}\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        float a = atan(vRing.y, vRing.x);
        vec2 o = vec2(cos(a), sin(a)); // round the ring, seamless
        float t = ringTime;
        // Patches waxing and waning in place, and two bright stretches running round it, each its own way.
        float n = hNoise(vec3(o * 2.2, t * 3.0 + ringSeed));
        float run = pow(0.5 + 0.5 * cos(a * 2.0 - t * 9.0 + ringSeed), 6.0) + pow(0.5 + 0.5 * cos(a * 3.0 + t * 7.0 + ringSeed * 1.7), 8.0);
        diffuseColor.rgb *= 0.25 + 1.1 * n * n + 0.9 * run;
      }`,
    );
  };
  m.customProgramCacheKey = () => 'thorhammer-ring'; // one program for every ring: the seed is a uniform
  return m;
}

/**
 * Round the hammer's head, a soft blue-white bloom pulsing (one sprite a Thor, always). Where it strikes (v5, the user
 * 05/12, after a reference): a white-blue flash a frame or two, and a jagged ring of electricity opening fast on the
 * ground and dying, under half a second; the arcs and the falling sparks are particles (effects.ts thorImpact).
 */
export class HammerFlares {
  private readonly blooms = new Map<number, Bloom>();
  private readonly bursts: Burst[] = [];
  private halo: Texture | undefined;
  private ring: Texture | undefined;
  private glow: Texture | undefined;
  private readonly ringGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  constructor(
    private readonly fx: Scene,
    private readonly ground: Scene,
  ) {}

  /** A Thor this frame: his hammer's head (world, none if not drawn), its size (world units). */
  step(id: number, head: Vector3 | undefined, size: number): void {
    let b = this.blooms.get(id);
    if (!b) {
      this.halo ??= haloTexture();
      const halo = new Sprite(new SpriteMaterial({ map: this.halo, color: 0x6aa6ff, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
      halo.renderOrder = 2;
      this.fx.add(halo);
      b = { halo, seen: true };
      this.blooms.set(id, b);
    }
    b.seen = true;
    b.halo.visible = !!head;
    if (!head) return;
    const t = performance.now() / 1000;
    b.halo.position.copy(head);
    b.halo.scale.setScalar(size * 2.7 * (1 + 0.08 * Math.sin(t * 2.6)));
    b.halo.material.opacity = 0.13 + 0.03 * Math.sin(t * 2.6) + 0.015 * Math.sin(t * 7.1); // v6: fainter, the head stays steel
  }

  /**
   * The hammer struck the ground at `at`: its flash, and its ring of electricity opening, `size` across at most (world
   * units), with a glow of blue light spreading under and round it and a softer ring in echo (v6, the user 05/12: more
   * of it, more magic). Drawn over what stands there (no depth test): seen even as he strikes a building.
   */
  strike(at: Vector3, size: number): void {
    this.halo ??= haloTexture();
    this.ring ??= ringTexture();
    this.glow ??= glowTexture();
    const seed = Math.random() * 50;
    const plane = (map: Texture, color: number, order: number) => {
      const m = new Mesh(this.ringGeo, living(new MeshBasicMaterial({ map, color, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }), seed));
      m.position.copy(at);
      m.rotation.y = Math.random() * Math.PI * 2;
      m.renderOrder = order;
      m.scale.setScalar(0.001);
      this.ground.add(m);
      return m;
    };
    const glow = plane(this.glow, 0xffffff, 2);
    const echo = plane(this.ring, 0x7ab0ff, 2);
    const ring = plane(this.ring, 0xffffff, 3);
    const flash = new Sprite(new SpriteMaterial({ map: this.halo, color: 0xdcecff, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
    flash.position.copy(at);
    flash.scale.setScalar(size * 0.6);
    flash.renderOrder = 3;
    this.fx.add(flash);
    this.bursts.push({ ring, echo, glow, flash, size, age: 0 });
  }

  /** After the frame's Thors: those not seen (gone, hidden, dead) lose their bloom; the bursts play on. */
  sweep(dt: number): void {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.flash.parent && b.age >= FLASH_S) {
        this.fx.remove(b.flash);
        b.flash.material.dispose();
      }
      if (b.age >= RING_S + ECHO_S) {
        for (const m of [b.ring, b.echo, b.glow]) {
          this.ground.remove(m);
          (m.material as MeshBasicMaterial).dispose();
        }
        this.bursts.splice(i, 1);
        continue;
      }
      // Opens fast, then on and on, slower, never stopping until it is out (v8, the user 05/12); its light falls from
      // the blow to nothing all the way, no plateau. Its echo the same, later and softer; its glow under it, wider.
      const open = (age: number) => 0.12 + 0.88 * Math.min(1, Math.max(0, age) / RING_S) ** 0.55;
      const fade = (age: number) => (age < 0 ? 0 : (1 - Math.min(1, age / RING_S)) ** 1.25);
      const k = b.age;
      for (const m of [b.ring, b.echo, b.glow]) ((m.material as MeshBasicMaterial).userData.time as { value: number }).value = k;
      b.ring.scale.setScalar(b.size * open(k));
      (b.ring.material as MeshBasicMaterial).opacity = fade(k);
      b.glow.scale.setScalar(b.size * 1.12 * open(k));
      (b.glow.material as MeshBasicMaterial).opacity = fade(k) * 0.85;
      b.echo.scale.setScalar(b.size * 0.92 * open(Math.max(0, k - ECHO_S)));
      (b.echo.material as MeshBasicMaterial).opacity = fade(k - ECHO_S) * 0.5;
    }
    for (const [id, b] of this.blooms) {
      if (b.seen) {
        b.seen = false;
        continue;
      }
      this.fx.remove(b.halo);
      b.halo.material.dispose();
      this.blooms.delete(id);
    }
  }
}
