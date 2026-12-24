import { BackSide, type Box3, Color, CylinderGeometry, Data3DTexture, FrontSide, LinearFilter, Mesh, type MeshStandardMaterial, NormalBlending, type Object3D, RedFormat, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';

/**
 * The Déflecteur's field. After a day of trials (a bubble, a cylinder of smoke, a cloud, a liquid plasma, smoke crossed
 * by beams), the user 07/12: « l'effet que fait un laser en traversant de la fumée ». So: a thin sheet of light on an open
 * cylinder round the tower, seen only where it cuts the smoke: masses of smoke lit in it, grainy, with curled edges
 * brightest where the sheet grazes them, and nothing between them; the smoke drifts slowly round and up and thins out as
 * it rises, so the sheet frays and is gone at the tower's top. White and blue only (« je ne veux pas de rose ou de
 * violet »), nothing on the ground (« Pas de lumière sur le sol »); the tower glows a pale blue with it (`towerSurfaces`).
 * Built in `holder`'s space round `box` (the building, in that space); returns its frame update.
 */
/** The cylinder's radius, in building widths. */
const RADIUS = 0.6;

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

/** The sheet of light on one side of the cylinder (`back`: its far half, behind the tower, dimmer). `aspect`: height / radius. */
const sheetMat = (t: { value: number }, reveal: { value: number }, seed: number, aspect: number, back: boolean) =>
  new ShaderMaterial({
    uniforms: { uT: t, uReveal: reveal, uNoise: { value: noise3d() }, uSeed: { value: +seed.toFixed(2) }, uTall: { value: +(aspect * 2.5).toFixed(2) } }, // (uniforms: written into the shader, each tower's program was its own, compiled as it came into view)
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    premultipliedAlpha: true, // light added, and the share of the background it hides in alpha
    side: back ? BackSide : FrontSide,
    vertexShader: `varying vec3 vP;
void main() {
  vP = vec3(normalize(position.xz), position.y).xzy; // round it (x, z) and up it (y, 0 at the foot, 1 at the top)
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform float uT; uniform float uReveal; uniform float uSeed; uniform float uTall; varying vec3 vP;
${NOISE}
void main() {
  float y = vP.y;
  // the smoke the sheet cuts: drifting slowly round and up, curled twice over into whirls and filaments by two fields
  // that change on their own as time goes, so the whirls are born, curl, stretch and come undone, not a still texture sliding
  float a = -uT * 0.12;
  float c = cos(a), s = sin(a);
  vec3 q = vec3((c * vP.x - s * vP.z) * 5.0, y * uTall - uT * 0.22, (s * vP.x + c * vP.z) * 5.0) + uSeed;
  vec3 w = vec3(dfN(q * 0.7 + vec3(uT * 0.21, 0.0, uT * 0.17)), dfN(q * 0.7 + vec3(5.2, 1.3 + uT * 0.19, -uT * 0.23)), dfN(q * 0.7 + vec3(9.1 - uT * 0.18, 4.7, 2.0 + uT * 0.2))) - 0.5;
  q += w * 2.2;
  vec3 v = vec3(dfN(q * 1.4 + vec3(3.3, uT * 0.31, 0.0)), dfN(q * 1.4 + vec3(7.7, 0.0, -uT * 0.27)), dfN(q * 1.4 + vec3(-uT * 0.29, 1.9, 0.0))) - 0.5;
  q += v * 1.4;
  float n = 0.55 * dfN(q) + 0.3 * dfN(q * 2.3 + 4.1) + 0.15 * dfN(q * 4.7 + 8.3);
  // the smoke thins out as it rises: fewer and fewer filaments, gone at the tower's top
  float th = 0.5 + 0.12 * smoothstep(0.35, 1.0, y);
  float fade = smoothstep(0.0, 0.04, y) * (1.0 - smoothstep(0.78, 1.0, y));
  // lit where the smoke is, dark where there is none
  float wn = fwidth(n);
  float grain = dfN(q * 5.0 + vec3(0.0, uT * 0.3, 0.0)); // the smoke's own fine texture in the light
  // masses of smoke in the light, grainy, with curled edges brightest where the sheet grazes them
  float fil = 1.0 - smoothstep(0.0, 0.045 + wn, abs(n - th));
  fil *= fil;
  float lit = fil * (0.3 + 0.8 * grain) + smoothstep(th - wn, th + wn, n) * (0.25 + 0.5 * smoothstep(th, th + 0.15, n)) * (0.3 + 0.9 * grain);
  // fluorescent cyan (the user 07/12: « légèrement fluorescent en cyan »), its curled edges paler at the heart; it hides a
  // little of what is behind it (alpha), so it reads cyan on the warm sand instead of a milky white added to it
  vec3 col = mix(vec3(0.0, 0.62, 0.78), vec3(0.45, 1.0, 1.0), fil * fil) * lit * 0.85;
  // shown up to uReveal only (render/units.ts laserStep: the field rising with the Émetteur's laser as it turns Déflecteur)
  float k = fade * ${back ? '0.45' : '1.0'} * (1.0 - smoothstep(uReveal - 0.04, uReveal, y));
  gl_FragColor = vec4(col * k, clamp(lit * 0.55, 0.0, 0.5) * k);
}`,
  });

export function deflectorField(holder: Object3D, box: Box3, seed: number): (t: number) => void {
  // The tower's own surfaces, before the field is hung on it: they take the field's light (below).
  const lit = towerSurfaces(holder);
  const size = box.getSize(new Vector3());
  const W = Math.max(size.x, size.z);
  const t = { value: 0 };
  const reveal = { value: 2 };
  // An open cylinder, its foot at 0 and its top at 1, scaled to the building.
  const g = new CylinderGeometry(RADIUS, RADIUS, 1, 48, 1, true);
  g.translate(0, 0.5, 0);
  // Its far half on the back faces, which the tower hides where it stands before them; its near half on the front faces.
  for (const back of [true, false]) {
    const m = new Mesh(g, sheetMat(t, reveal, ((seed * 0.618) % 1) * 40, size.y / (RADIUS * W), back));
    m.userData.noPick = true;
    m.userData.noShadow = true;
    m.userData.reveal = reveal; // how high it is shown, in its own height (0 foot, 1 top)
    m.renderOrder = back ? 5 : 7;
    m.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    m.scale.set(W, size.y, W);
    holder.add(m);
  }
  // The field's light (the user 07/12: « générant de la lumière »), without a light of the renderer's (none in the game:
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
