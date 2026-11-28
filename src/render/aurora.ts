import { AdditiveBlending, BufferGeometry, type DataTexture, DataTexture as Data, DoubleSide, Float32BufferAttribute, Mesh, NearestFilter, RedFormat, ShaderMaterial, Vector2 } from 'three';
import { type GameMap, heightAt } from '../map';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';

/** Curtains of light over each mineral field, and segments along each curtain. */
const CURTAINS = 3;
const SEGMENTS = 10;

/**
 * Over the mineral fields, an aurora: a few thin veils of amber light hanging in arcs above each field, rippling and
 * drifting slowly. One mesh and one draw call for every field on the map, animated on the graphics card from the
 * clock; shown only where the player has sight, and fading as a field runs dry. Rendering only.
 */
export class Aurora {
  readonly mesh: Mesh;
  private readonly time = { value: 0 };
  /** Amount left in each field, 0..255, one texel per field. */
  private readonly left: Data;
  private readonly ids: number[] = [];

  constructor(map: GameMap, private readonly world: World, fog: DataTexture) {
    const fields = [...world.entities.values()].filter((e) => e.type === 'minerai');
    const n = Math.max(1, fields.length);
    this.left = new Data(new Uint8Array(n), n, 1, RedFormat);
    this.left.magFilter = this.left.minFilter = NearestFilter;
    const pos: number[] = [];
    const curtain: number[] = []; // u along the veil (0..1), v up it (0..1), its middle's angle, field texel
    const index: number[] = [];
    fields.forEach((e, f) => {
      this.ids.push(e.id);
      const x = e.x / FP;
      const z = e.y / FP;
      const y = heightAt(map, x, z);
      for (let c = 0; c < CURTAINS; c++) {
        const a0 = (c / CURTAINS + (((e.id * 7 + c * 13) % 97) / 97) * 0.2) * Math.PI * 2;
        const base = pos.length / 3;
        for (let s = 0; s <= SEGMENTS; s++) {
          const u = s / SEGMENTS;
          for (const v of [0, 1]) {
            // The field's centre: the vertex shader lays the veil out round it.
            pos.push(x, y, z);
            curtain.push(u, v, a0, (f + 0.5) / n);
          }
          if (s) index.push(base + s * 2 - 2, base + s * 2 - 1, base + s * 2, base + s * 2 - 1, base + s * 2 + 1, base + s * 2);
        }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('curtain', new Float32BufferAttribute(curtain, 4));
    g.setIndex(index);
    const m = new ShaderMaterial({
      uniforms: { time: this.time, fogMap: { value: fog }, left: { value: this.left }, mapSize: { value: new Vector2(map.width, map.height) } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: `
        attribute vec4 curtain;
        uniform float time;
        uniform sampler2D fogMap, left;
        uniform vec2 mapSize;
        varying vec2 vUv;
        varying float vGlow, vSeed;
        void main() {
          float u = curtain.x, v = curtain.y, a0 = curtain.z;
          float seed = fract(sin(a0 * 12.9898) * 43758.5);
          // An arc of about 80 degrees, its radius and height rippling slowly; the whole veil turns a little.
          float a = a0 + (u - 0.5) * 1.4 + sin(time * 0.05 + seed * 6.0) * 0.4;
          float r = 0.95 + 0.18 * sin(u * 5.0 + time * 0.6 + seed * 9.0);
          float lift = 0.55 + 0.12 * sin(u * 4.0 - time * 0.45 + seed * 5.0);
          vec3 p = position + vec3(cos(a) * r, lift + v * (1.1 + 0.25 * sin(u * 3.0 + time * 0.35 + seed * 4.0)), sin(a) * r);
          // Only in sight (in the field's tile), and dimmer as the field runs dry.
          float seen = texture2D(fogMap, position.xz / mapSize).r;
          float amount = texture2D(left, vec2(curtain.w, 0.5)).r;
          vGlow = smoothstep(0.6, 0.95, seen) * (0.25 + 0.75 * amount) * step(0.004, amount);
          vUv = vec2(u, v);
          vSeed = seed;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float time;
        varying vec2 vUv;
        varying float vGlow, vSeed;
        void main() {
          // Soft at both ends and fading upwards from a brighter hem, with slow vertical rays drifting along it.
          float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
          float hem = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.6);
          float rays = 0.55 + 0.45 * sin(vUv.x * 23.0 + time * 0.8 + vSeed * 30.0) * sin(vUv.x * 9.0 - time * 0.5);
          float pulse = 0.75 + 0.25 * sin(time * 0.7 + vSeed * 20.0);
          vec3 colour = mix(vec3(1.0, 0.55, 0.16), vec3(1.0, 0.82, 0.45), vUv.y);
          gl_FragColor = vec4(colour * (0.22 * edge * hem * rays * pulse * vGlow), 1.0);
        }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.userData.noPick = true;
  }

  /** Each frame: seconds elapsed. Refreshes the fields' amounts (no allocation). */
  update(dt: number): void {
    this.time.value += dt;
    const data = this.left.image.data as Uint8Array;
    let changed = false;
    for (let i = 0; i < this.ids.length; i++) {
      const e = this.world.entities.get(this.ids[i]);
      const k = e ? Math.round(255 * Math.min(1, e.amount / (e.def as { amount: number }).amount)) : 0;
      if (data[i] !== k) {
        data[i] = k;
        changed = true;
      }
    }
    if (changed) this.left.needsUpdate = true;
  }
}
