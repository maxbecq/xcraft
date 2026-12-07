import { AdditiveBlending, BackSide, type Box3, Color, CylinderGeometry, Data3DTexture, FrontSide, LinearFilter, Mesh, type MeshStandardMaterial, type Object3D, PlaneGeometry, RedFormat, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import { isLite } from './textures';

/**
 * The Déflecteur's field (the user, 07/12: « je voulais un cylindre, qui ne monte que jusqu'en haut du bâtiment, comme
 * fait de fumée de plasma qui tournoie autour du bâtiment avec halo. Rien sur le sol »; then, of sheets of smoke: « que ça
 * garde globalement la forme d'un cylindre, mais que ça soit plus épais et plus matiéré qu'un simple film 2D. Un vrai
 * fluide/nuage plasma qui tourbillonne autour du bâtiment »). A cloud of plasma with depth: a closed cylinder only
 * carries it, its shader marches each ray through a thick ring round the tower (from `R_IN` to `R_OUT` of the
 * building's width, from its foot to its top) and gathers a 3D noise wound into a whirl: it turns round the tower, faster
 * near it, twists with the height and rises slowly. Each step is lit from one side by a second, cheaper look towards the
 * light, so the cloud has a lit flank and a dark one; deep indigo and violet, denser cyan filaments in its thick, a soft
 * halo where it thins. The ring's edges are torn by the noise but the cylinder still reads. Its far half is drawn on the
 * cylinder's back faces, so the tower hides it where it stands before it, its near half on the front faces; the head on top
 * shows through the thin parts. Then, of that cloud: « Mieux, mais avec des reflets blancs/bleu, plus proche du bâtiment et
 * générant de la lumière »: the ring hugs the tower, white-blue glints catch the light on its filaments, the filaments glow,
 * and the plasma lights the tower and the ground round its foot (below, `towerSurfaces` and `groundLight`). Nothing rises
 * above the tower, no ring on the ground. Built in `holder`'s space round `box` (the building, in that space); returns its frame update.
 */
const R_IN = 0.36;
const R_OUT = 0.64;

/** Smooth value noise, one lattice cell every `CELL` texels, tiling every `SIDE`: read once a step where the shader's
 * own would take eight hashes (ten Déflecteurs on a 1080p screen cost 31-45 ms a frame with those). Made once. */
const SIDE = 64;
const CELL = 8;
let noiseTex: Data3DTexture | undefined;
function noise3d(): Data3DTexture {
  if (noiseTex) return noiseTex;
  const L = SIDE / CELL;
  let s = 0x2545f491;
  const lattice = Float32Array.from({ length: L * L * L }, () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32));
  const at = (x: number, y: number, z: number) => lattice[(x % L) + (y % L) * L + (z % L) * L * L];
  const fade = (f: number) => f * f * (3 - 2 * f);
  const data = new Uint8Array(SIDE ** 3);
  for (let z = 0; z < SIDE; z++)
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++) {
        const ix = Math.floor(x / CELL), iy = Math.floor(y / CELL), iz = Math.floor(z / CELL);
        const fx = fade((x % CELL) / CELL), fy = fade((y % CELL) / CELL), fz = fade((z % CELL) / CELL);
        const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
        const v = lerp(
          lerp(lerp(at(ix, iy, iz), at(ix + 1, iy, iz), fx), lerp(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), fx), fy),
          lerp(lerp(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), fx), lerp(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), fx), fy),
          fz,
        );
        data[x + y * SIDE + z * SIDE * SIDE] = Math.round(v * 255);
      }
  noiseTex = new Data3DTexture(data, SIDE, SIDE, SIDE);
  noiseTex.format = RedFormat;
  noiseTex.minFilter = noiseTex.magFilter = LinearFilter;
  noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = RepeatWrapping;
  noiseTex.unpackAlignment = 1;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

const NOISE = `
uniform highp sampler3D uNoise;
float dfN(vec3 p) { return texture(uNoise, p * ${(1 / (SIDE / CELL)).toFixed(4)}).r; }`;

const fieldMat = (t: { value: number }, seed: number, steps: number, back: boolean) =>
  new ShaderMaterial({
    uniforms: { uT: t, uNoise: { value: noise3d() } },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: back ? BackSide : FrontSide,
    vertexShader: `varying vec3 vPos; varying vec3 vCam;
void main() {
  vPos = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    // Local space: the tower's axis is y, its foot at 0, its top at 1; one unit across is the building's width.
    fragmentShader: `uniform float uT; varying vec3 vPos; varying vec3 vCam;
${NOISE}
const float RI = ${R_IN.toFixed(2)}, RO = ${R_OUT.toFixed(2)};
// the whirl: turned round the axis, faster near the tower, twisted with the height, rising slowly
vec3 whirl(vec3 p) {
  float r = length(p.xz);
  float a = uT * (0.9 - 0.5 * r) + p.y * 2.2;
  float c = cos(a), s = sin(a);
  return vec3(c * p.x - s * p.z, p.y - uT * 0.06, s * p.x + c * p.z) * vec3(3.2, 2.4, 3.2) + ${seed.toFixed(2)};
}
float density(vec3 p, out float fil) {
  vec3 q = whirl(p);
  float n = 0.5 * dfN(q) + 0.3 * dfN(q * 2.1 + 3.7);
  float r = length(p.xz) + (n - 0.4) * 0.14;
  float ring = smoothstep(RI, RI + 0.08, r) * (1.0 - smoothstep(RO - 0.12, RO, r));
  float height = smoothstep(0.0, 0.1, p.y) * (1.0 - smoothstep(0.8, 1.0, p.y + (n - 0.4) * 0.12));
  n += 0.2 * dfN(q * 4.3 + 7.1);
  // filaments: thin ridges of a finer noise, stretched along the whirl
  float ridge = 1.0 - abs(2.0 * dfN(q * vec3(1.6, 5.0, 1.6) + 11.0) - 1.0);
  fil = pow(ridge, 6.0);
  return clamp((n - 0.4) * 4.5, 0.0, 1.0) * ring * height;
}
float coarse(vec3 p) { // the look towards the light: one octave
  float r = length(p.xz);
  return clamp((dfN(whirl(p)) - 0.35) * 2.5, 0.0, 1.0) * smoothstep(RI, RI + 0.08, r) * (1.0 - smoothstep(RO - 0.12, RO, r));
}
void main() {
  // the ray from the eye, and where it crosses the cylinder (its wall, its top and foot)
  vec3 o = vCam, d = normalize(vPos - vCam);
  float a = dot(d.xz, d.xz), b = dot(o.xz, d.xz), c = dot(o.xz, o.xz) - RO * RO, disc = b * b - a * c;
  if (disc <= 0.0 || a < 1e-6) discard;
  float t0 = (-b - sqrt(disc)) / a, t1 = (-b + sqrt(disc)) / a;
  if (abs(d.y) > 1e-5) { float y0 = -o.y / d.y, y1 = (1.0 - o.y) / d.y; t0 = max(t0, min(y0, y1)); t1 = min(t1, max(y0, y1)); }
  // this mesh's half only: the near one (before the plane through the axis facing the eye) or the far one
  float k = dot(d.xz, o.xz);
  float tp = abs(k) > 1e-6 ? -dot(o.xz, o.xz) / k : 1e9;
  if (${back ? '1.0' : '0.0'} > 0.5) t0 = max(t0, tp); else t1 = min(t1, tp);
  if (t1 <= t0) discard;
  const int N = ${steps};
  float dt = (t1 - t0) / float(N);
  float t = t0 + dt * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); // jittered start (gradient noise): no banding
  vec3 L = normalize(vec3(0.5, 0.6, 0.35));
  vec3 col = vec3(0.0);
  float T = 1.0;
  for (int i = 0; i < N; i++) {
    vec3 p = o + d * t;
    float fil;
    float den = density(p, fil);
    if (den > 0.01) {
      float shade = exp(-coarse(p + L * 0.12) * 2.2);
      float side = 0.6 + 0.4 * dot(normalize(p.xz + 1e-4), normalize(L.xz));
      vec3 c0 = mix(vec3(0.06, 0.025, 0.2), vec3(0.38, 0.2, 0.78), shade * side);
      c0 = mix(c0, vec3(0.45, 0.9, 1.0) * (0.7 + 0.5 * shade), fil * smoothstep(0.35, 0.8, den) * 0.9);
      // bright white-blue glints where a filament catches the light on the lit flank
      float glint = smoothstep(0.25, 0.65, fil * shade * side) * smoothstep(0.3, 0.7, den);
      c0 = mix(c0, vec3(0.88, 0.95, 1.0) * 1.8, glint);
      float st = 1.0 - exp(-den * dt * 28.0);
      col += T * st * c0;
      // the plasma's own light: its filaments glow, seen through the cloud
      col += T * vec3(0.35, 0.65, 1.0) * fil * den * dt * 3.0;
      T *= 1.0 - st;
      if (T < 0.03) break;
    }
    // the halo: a soft cyan glow where the cloud thins out
    col += T * vec3(0.25, 0.55, 0.9) * smoothstep(0.0, 0.08, den) * (1.0 - smoothstep(0.08, 0.3, den)) * dt * 0.5;
    t += dt;
  }
  gl_FragColor = vec4(col, 1.0 - T);
}`,
  });

export function deflectorField(holder: Object3D, box: Box3, seed: number): (t: number) => void {
  // The tower's own surfaces, before the field is hung on it: they take the plasma's light (below).
  const lit = towerSurfaces(holder);
  const size = box.getSize(new Vector3());
  const W = Math.max(size.x, size.z);
  const t = { value: 0 };
  // A closed cylinder a little wider than the ring, its foot at 0 and its top at 1, scaled to the building.
  const g = new CylinderGeometry(R_OUT * 1.01, R_OUT * 1.01, 1, 32, 1, false);
  g.translate(0, 0.5, 0);
  // Two halves of the cloud: the far one on the cylinder's back faces, which the tower hides where it stands before
  // them; then the near one on its front faces, before the tower.
  const steps = isLite() ? 8 : 16;
  for (const back of [true, false]) {
    const m = new Mesh(g, fieldMat(t, ((seed * 0.618) % 1) * 40, steps, back));
    m.userData.noPick = true;
    m.userData.noShadow = true;
    m.renderOrder = back ? 5 : 6;
    m.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    m.scale.set(W, size.y, W);
    holder.add(m);
  }
  // The plasma's light (the user 07/12: « générant de la lumière »), without a light of the renderer's (none in the game:
  // one would weigh on every material on screen): the tower glows a pale blue that breathes with it, and a soft light
  // lies on the ground round its foot, strongest at the tower and fading out, no ring.
  const pool = new Mesh(new PlaneGeometry(1, 1), groundLight(t, seed));
  pool.rotation.x = -Math.PI / 2;
  // Laid 0.12 world units up: the building's foot sinks into the ground, which would hide it.
  pool.position.set((box.min.x + box.max.x) / 2, box.min.y + 0.12 / holder.getWorldScale(new Vector3()).y, (box.min.z + box.max.z) / 2);
  pool.scale.set(W * 2.6, W * 2.6, 1);
  pool.userData.noPick = true;
  pool.userData.noShadow = true;
  pool.renderOrder = 4;
  holder.add(pool);
  const phase = ((seed * 0.618) % 1) * Math.PI * 2;
  return (time: number) => {
    t.value = time;
    const k = 0.3 + 0.08 * Math.sin(time * 2.3 + phase) + 0.04 * Math.sin(time * 7.1 + phase * 3);
    for (const m of lit) m.emissiveIntensity = k;
  };
}

/** The tower's lit materials, its own copies (freed with the view: `owned`, as models.ts marks them), turned to glow pale
 * blue. Not its glowing lines (`fx_*`), nor a material that glows already. */
function towerSurfaces(holder: Object3D): MeshStandardMaterial[] {
  const out: MeshStandardMaterial[] = [];
  holder.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    for (let p: Object3D | null = o; p && p !== holder; p = p.parent) if (p.name.startsWith('fx_')) return;
    const mat = mesh.material as MeshStandardMaterial;
    if (Array.isArray(mat) || !mat.isMeshStandardMaterial || mat.emissiveMap || mat.emissive.getHex() !== 0) return;
    const c = mat.clone();
    c.userData.owned = true;
    c.onBeforeCompile = mat.onBeforeCompile;
    c.customProgramCacheKey = mat.customProgramCacheKey;
    c.emissive = new Color(0x6a9cff);
    c.emissiveIntensity = 0.3;
    mesh.material = c;
    out.push(c);
  });
  return out;
}

/** The plasma's light on the ground: added to it, pale blue, from the tower's foot out to 1.3 of its width. */
const groundLight = (t: { value: number }, seed: number) =>
  new ShaderMaterial({
    uniforms: { uT: t },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float fall = pow(1.0 - smoothstep(0.1, 1.0, r), 1.5);
  float k = 0.85 + 0.12 * sin(uT * 2.3 + ${(((seed * 0.618) % 1) * Math.PI * 2).toFixed(3)}) + 0.05 * sin(uT * 7.1);
  gl_FragColor = vec4(vec3(0.25, 0.45, 1.0) * fall * 0.9 * k, 1.0);
}`,
  });
