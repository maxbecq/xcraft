import { type BufferGeometry, DataTexture, FloatType, InstancedBufferGeometry, type InstancedMesh, Matrix4, MathUtils, Mesh, NearestFilter, type Material, type Object3D, RGBAFormat, type Scene, ShaderMaterial, SkinnedMesh, type Texture, type Vector3 } from 'three';

/**
 * What a unit slowed by a Gravité alourdie shows: images of itself left behind, in the poses it had, that catch it up
 * (backlog 542; the user 23/12: « une sorte d'animation de rémanence des unités, comme pour illustrer leur lenteur »,
 * then « avec des occurences plus rapprochées et qui vont deux fois moins loin »). All of it is on the slowed unit
 * alone: nothing points to the socle, which its owner may not see.
 */
const SLOTS = 5;
/** Seconds between two images left behind; each lives SLOTS times as long. */
const EVERY = 0.145;

const VERTEX = /* glsl */ `
  uniform mat4 uPast[${SLOTS}];
  uniform float uAge[${SLOTS}];
  uniform mat4 uNow;
  uniform float uStill;
  uniform float uTall;
  uniform float uFoot;
  varying vec3 vN;
  varying float vAge;
  varying float vApart;
  #ifdef POSED
    uniform mat4 uBind;
    uniform highp sampler2D uPoses;
    uniform highp sampler2D uPose;
    attribute vec4 skinIndex;
    attribute vec4 skinWeight;
    mat4 bone(highp sampler2D tex, float i, int row) {
      int size = textureSize(tex, 0).x, j = int(i) * 4, x = j % size, y = j / size + row * size;
      return mat4(texelFetch(tex, ivec2(x, y), 0), texelFetch(tex, ivec2(x + 1, y), 0), texelFetch(tex, ivec2(x + 2, y), 0), texelFetch(tex, ivec2(x + 3, y), 0));
    }
    mat4 pose(highp sampler2D tex, int row) {
      return (bone(tex, skinIndex.x, row) * skinWeight.x + bone(tex, skinIndex.y, row) * skinWeight.y
        + bone(tex, skinIndex.z, row) * skinWeight.z + bone(tex, skinIndex.w, row) * skinWeight.w) * uBind;
    }
  #endif
  void main() {
    mat4 now = uNow;
    #ifdef POSED
      now = uNow * pose(uPose, 0);
    #endif
    vec3 here = (now * vec4(position, 1.0)).xyz;
    float age = uAge[gl_InstanceID];
    mat4 past = uPast[gl_InstanceID];
    #ifdef POSED
      past = past * pose(uPoses, gl_InstanceID);
    #endif
    vec3 there = (past * vec4(position, 1.0)).xyz;
    // it stays where the unit was, then catches it up; on a unit standing still it comes down onto it instead
    vec3 w = mix(there, here, smoothstep(0.5, 1.0, age));
    w.y += uStill * uTall * 0.16 * (1.0 - age) * (1.0 - age);
    vApart = smoothstep(0.03, 0.16, distance(w, here)) * (1.0 - 0.5 * uStill); // fainter at rest, where they come down over the body
    vN = normalize(mat3(viewMatrix) * mat3(past) * normal);
    vAge = age;
    // drawn as if a little farther than it is (never under the ground): its own body hides it, only what trails shows
    vec4 seen = viewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * seen;
    seen.z -= clamp((w.y - uFoot) * 0.8, 0.0, 0.45 * uTall);
    vec4 back = projectionMatrix * seen;
    gl_Position.z = back.z / back.w * gl_Position.w;
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uK;
  varying vec3 vN;
  varying float vAge;
  varying float vApart;
  void main() {
    float rim = pow(1.0 - abs(normalize(vN).z), 1.6);
    float a = uK * vApart * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge * vAge) * (0.6 + 0.4 * rim);
    // the rows of an old LCD that has not let go of its last image
    a *= mod(floor(gl_FragCoord.y / 2.0), 2.0) < 0.5 ? 1.0 : 0.72;
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.05, 0.3, 0.05), vec3(0.42, 1.0, 0.24), rim), a);
    #include <colorspace_fragment>
  }`;

interface Part { src: Mesh; mesh: Mesh<BufferGeometry, ShaderMaterial>; poses?: DataTexture }
interface Heavy { model: Object3D; parts: Part[]; ages: number[]; next: number; slot: number; k: number; seen: boolean; foot: Vector3; was: Vector3; still: number; tall: number }

/** A part's geometry drawn SLOTS times: its own attributes, shared, never copied nor freed here. */
const echoes = new WeakMap<BufferGeometry, InstancedBufferGeometry>();
function echo(g: BufferGeometry): InstancedBufferGeometry {
  let e = echoes.get(g);
  if (!e) {
    e = new InstancedBufferGeometry();
    e.setIndex(g.index);
    for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) if (g.getAttribute(n)) e.setAttribute(n, g.getAttribute(n));
    e.setDrawRange(g.drawRange.start, g.drawRange.count);
    e.instanceCount = SLOTS;
    echoes.set(g, e);
  }
  return e;
}

export class HeavyUnits {
  private readonly live = new Map<number, Heavy>();

  constructor(private readonly scene: Scene) {}

  /** Called every frame for each slowed unit in sight: its drawn model, its foot, its body's height. */
  put(id: number, model: Object3D, foot: Vector3, tall: number): void {
    let h = this.live.get(id);
    if (h && (h.model !== model || h.foot.distanceTo(foot) > 2)) this.drop(id, h), (h = undefined); // another body, or carried elsewhere at once
    if (!h) {
      h = { model, parts: this.skins(model), ages: new Array(SLOTS).fill(1), next: 0, slot: 0, k: 0, seen: true, foot: foot.clone(), was: foot.clone(), still: 1, tall };
      this.live.set(id, h);
    }
    h.seen = true;
    h.foot.copy(foot);
  }

  private skins(model: Object3D): Part[] {
    const parts: Part[] = [];
    model.traverseVisible((o) => {
      const src = o as Mesh;
      if (!src.isMesh || (src as unknown as InstancedMesh).isInstancedMesh || src.userData.auraSkin || src.userData.stoneSkin || !src.geometry.getAttribute('normal')) return;
      if ([src.material].flat().some((m) => (m as Material).transparent || (m as ShaderMaterial).isShaderMaterial)) return;
      const posed = src instanceof SkinnedMesh;
      const mat = new ShaderMaterial({
        defines: posed ? { POSED: '' } : {},
        uniforms: {
          uPast: { value: Array.from({ length: SLOTS }, () => new Matrix4()) }, uAge: { value: new Array(SLOTS).fill(1) }, uNow: { value: new Matrix4() },
          uStill: { value: 0 }, uTall: { value: 1 }, uFoot: { value: 0 }, uK: { value: 0 },
          uBind: { value: posed ? src.bindMatrix : null }, uPoses: { value: null as Texture | null }, uPose: { value: null as Texture | null },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: true, // each image one clean silhouette, not its inside seen through it
      });
      const mesh = new Mesh<BufferGeometry, ShaderMaterial>(echo(src.geometry), mat);
      Object.assign(mesh.userData, { noPick: true, noAo: true });
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      parts.push({ src, mesh });
    });
    return parts;
  }

  private drop(id: number, h: Heavy): void {
    for (const p of h.parts) this.scene.remove(p.mesh), p.mesh.material.dispose(), p.poses?.dispose();
    this.live.delete(id);
  }

  /** Its body as it stands now, and every EVERY seconds an image of it left behind (its pose too, for a skinned body). */
  private pose(h: Heavy, dt: number): void {
    const pace = dt > 0 ? h.foot.distanceTo(h.was) / dt : 0;
    h.was.copy(h.foot);
    h.still += ((pace < 0.12 ? 1 : 0) - h.still) * Math.min(1, dt * 4);
    for (let i = 0; i < SLOTS; i++) h.ages[i] = Math.min(1, h.ages[i] + dt / (EVERY * SLOTS));
    h.next -= dt;
    const shoot = h.next <= 0 && h.seen;
    if (shoot) {
      h.next = EVERY;
      h.slot = (h.slot + 1) % SLOTS;
      h.ages[h.slot] = 0;
    }
    for (const p of h.parts) {
      const { src, mesh } = p;
      const u = mesh.material.uniforms;
      let shown = true;
      for (let o: Object3D | null = src; o && shown; o = o.parent) shown = o.visible;
      const skeleton = src instanceof SkinnedMesh ? src.skeleton : undefined;
      mesh.visible = shown && h.k > 0 && (!skeleton || !!skeleton.boneTexture);
      if (!mesh.visible) continue;
      const now = (u.uNow.value as Matrix4).copy(src.matrixWorld);
      if (skeleton) {
        now.multiply((src as SkinnedMesh).bindMatrixInverse);
        u.uPose.value = skeleton.boneTexture;
        const n = skeleton.boneTexture!.image.width as number;
        if (p.poses?.image.width !== n) {
          p.poses?.dispose();
          p.poses = new DataTexture(new Float32Array(n * n * 4 * SLOTS), n, n * SLOTS, RGBAFormat, FloatType);
          p.poses.minFilter = p.poses.magFilter = NearestFilter;
          for (let i = 0; i < SLOTS; i++) (p.poses.image.data as Float32Array).set(skeleton.boneMatrices!, i * n * n * 4);
          p.poses.needsUpdate = true;
          u.uPoses.value = p.poses;
        }
        if (shoot) {
          (p.poses!.image.data as Float32Array).set(skeleton.boneMatrices!, h.slot * n * n * 4);
          p.poses!.needsUpdate = true;
        }
      }
      if (shoot) (u.uPast.value as Matrix4[])[h.slot].copy(now);
      u.uAge.value = h.ages;
      u.uStill.value = h.still;
      u.uTall.value = h.tall;
      u.uFoot.value = h.foot.y;
      u.uK.value = h.k;
    }
  }

  /** Moves every slowed unit's look on, fading out those not put any more. Call once a frame, after the puts. */
  step(dt: number): void {
    for (const [id, h] of this.live) {
      h.k = MathUtils.clamp(h.k + (h.seen ? dt / 0.4 : -dt / 0.4), 0, 1);
      if (!h.seen && h.k === 0) {
        this.drop(id, h);
        continue;
      }
      this.pose(h, dt);
      h.seen = false;
    }
  }
}
