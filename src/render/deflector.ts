import { BackSide, type Box3, Color, CylinderGeometry, Data3DTexture, FrontSide, LinearFilter, Mesh, type MeshStandardMaterial, type Object3D, RedFormat, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import { isLite } from './textures';

/**
 * The Déflecteur's field (the user, 07/12: « je voulais un cylindre, qui ne monte que jusqu'en haut du bâtiment, comme
 * fait de fumée de plasma qui tournoie autour du bâtiment avec halo. Rien sur le sol »; then, of sheets of smoke: « que ça
 * garde globalement la forme d'un cylindre, mais que ça soit plus épais et plus matiéré qu'un simple film 2D. Un vrai
 * fluide/nuage plasma qui tourbillonne autour du bâtiment »). A cloud of plasma with depth: a closed cylinder only
 * carries it, its shader marches each ray through a thick ring round the tower (from `R_IN` to `R_OUT` of the
 * building's width, from its foot to its top) and gathers a 3D noise wound into a whirl: it turns round the tower, faster
 * near it, twists with the height and rises slowly. Each step is lit from one side by a second, cheaper look towards the
 * light, so the cloud has a lit flank and a dark one; white and blue (the user 07/12: « je ne veux pas de rose ou de violet, juste
 * du blanc/bleue »): slate blue in its shade, white where lit, pale blue filaments in its thick, a soft halo where it thins. The ring's edges are torn by the noise but the cylinder still reads. Its far half is drawn on the
 * cylinder's back faces, so the tower hides it where it stands before it, its near half on the front faces; the head on top
 * shows through the thin parts. Then, of that cloud: « Mieux, mais avec des reflets blancs/bleu, plus proche du bâtiment et
 * générant de la lumière »: the ring hugs the tower, white-blue glints catch the light on its filaments, the filaments glow,
 * and the plasma lights the tower (below, `towerSurfaces`). Nothing rises above the tower, nothing on the ground. Built in `holder`'s space round `box` (the building, in that space); returns its frame update.
 * Then: « Là ça ressemble trop à une tornade, il manque le côté liquide et électrique du plasma »: the whirl and its
 * streaks give way to a heavy liquid, two smooth octaves under a slow warp, turning slowly and barely twisted, in rounded
 * volutes with holes between them. Its skin is shaded once a ray where the ray truly enters it (normal from the density's
 * slope): a sheen, a hard white glint, a frosted rim. Thin white-blue arcs crackle on it: level lines of a jagged noise,
 * lit in patches that jump about nine times a second and fade at once.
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
// the flow: a heavy liquid, turning slowly round the axis, barely twisted, its body undulating under a slow warp
vec3 flow(vec3 p) {
  float a = uT * 0.12 + p.y * 0.5;
  float c = cos(a), s = sin(a);
  vec3 q = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) * vec3(2.6, 1.7, 2.6) + ${seed.toFixed(2)};
  vec2 w = vec2(dfN(q * 0.55 + vec3(0.0, uT * 0.09, 0.0)), dfN(q * 0.55 + vec3(5.2, -uT * 0.07, 1.3))) - 0.5;
  return q + vec3(w.x, w.y * 0.7, w.y) * 1.5;
}
// two smooth octaves only: rounded volutes, no streaks
float density(vec3 p) {
  vec3 q = flow(p);
  float n = 0.68 * dfN(q) + 0.32 * dfN(q * 1.9 + 3.7);
  float r = length(p.xz) + (n - 0.5) * 0.16;
  float ring = smoothstep(RI, RI + 0.07, r) * (1.0 - smoothstep(RO - 0.1, RO, r));
  float height = smoothstep(0.0, 0.08, p.y) * (1.0 - smoothstep(0.82, 1.0, p.y + (n - 0.5) * 0.12));
  return smoothstep(0.5, 0.6, n) * ring * height;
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
  vec3 deep = vec3(0.02, 0.06, 0.24), mid = vec3(0.16, 0.38, 0.9);
  vec3 col = vec3(0.0), ps = vec3(0.0);
  float T = 1.0, Th = 0.0, prev = 1.0;
  bool hit = false;
  for (int i = 0; i < N; i++) {
    vec3 p = o + d * t;
    float den = density(p);
    if (den > 0.01) {
      if (!hit && den > 0.3 && prev < 0.3) {
        // the liquid's skin, once a ray where it truly enters (not where the far half starts inside it): found between
        // this step and the last, its normal from the density's slope, a sheen, a hard glint, a frosted rim
        hit = true;
        p -= d * dt * (den - 0.3) / max(den - prev, 1e-3);
        ps = p;
        const float e = 0.05;
        vec3 g = vec3(density(p + vec3(e, 0, 0)), density(p + vec3(0, e, 0)), density(p + vec3(0, 0, e))) - den;
        vec3 nrm = dot(g, g) > 1e-6 ? -normalize(g) : normalize(vec3(p.x, 0.0, p.z));
        float diff = 0.3 + 0.7 * max(dot(nrm, L), 0.0);
        vec3 rf = reflect(d, nrm);
        float spec = pow(max(dot(rf, L), 0.0), 48.0);
        float fres = pow(1.0 - abs(dot(nrm, d)), 6.0);
        vec3 skin = mix(deep, mid * 0.65, diff * diff) + vec3(0.55, 0.75, 1.0) * 0.12 * smoothstep(-0.2, 0.7, rf.y)
          + vec3(0.95, 0.98, 1.0) * spec * 2.2 + vec3(0.75, 0.88, 1.0) * fres * 1.3;
        float sa = 0.55;
        col += T * sa * skin;
        Th = T;
        T *= 1.0 - sa;
      }
      // the liquid's thick body behind its skin: deep blue, a little lighter on its lit flank
      float side = 0.5 + 0.5 * dot(normalize(p.xz + 1e-4), normalize(L.xz));
      float st = 1.0 - exp(-den * dt * 18.0);
      col += T * st * (mix(deep, mid * 0.45, side * den) + vec3(0.1, 0.3, 0.9) * 0.35 * den * den);
      T *= 1.0 - st;
      if (T < 0.03) break;
    }
    prev = den;
    // a faint frost where the liquid thins out
    col += T * vec3(0.55, 0.75, 1.0) * smoothstep(0.0, 0.06, den) * (1.0 - smoothstep(0.06, 0.25, den)) * dt * 0.6;
    t += dt;
  }
  // electric arcs in the liquid: thin level lines of a jagged noise, lit in patches that jump about nine times a second
  // and fade at once, so they crackle and branch and never stay; read out of the loop (fwidth), on the skin only
  float tick = floor(uT * 9.0), f = fract(uT * 9.0);
  vec3 jump = vec3(tick * 1.7, tick * 2.3, tick * 0.9);
  vec3 ap = ps * vec3(7.0, 5.0, 7.0) + jump;
  float ln = abs(dfN(ap) + 0.5 * dfN(ap * 2.3 + 1.7) - 0.75);
  float w = fwidth(ln);
  float arc = 1.0 - smoothstep(0.0, w * 2.0 + 0.016, ln);
  float core = 1.0 - smoothstep(0.0, w + 0.003, ln);
  float zone = smoothstep(0.55, 0.66, dfN(ps * 1.8 + jump * 0.37));
  float flick = exp(-f * 3.5) * (0.55 + 0.45 * step(0.5, fract(sin(tick * 12.9898 + ${seed.toFixed(2)}) * 43758.5)));
  if (hit) col += Th * (vec3(0.45, 0.72, 1.0) * arc + vec3(0.95, 0.98, 1.0) * core * 1.5) * zone * flick * 1.4;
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
  // one would weigh on every material on screen): the tower glows a pale blue that breathes with it. None on the ground
  // (the user 07/12: « Pas de lumière sur le sol »).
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
