import { type Box3, CylinderGeometry, DoubleSide, Mesh, type Object3D, ShaderMaterial, Vector3 } from 'three';

/**
 * The Déflecteur's field (the user, 07/12: « je voulais un cylindre, qui ne monte que jusqu'en haut du bâtiment, comme
 * fait de fumée de plasma qui tournoie autour du bâtiment avec halo. Rien sur le sol »; then, of a single smooth shell:
 * « je veux vraiment de la matière plasma qui tournoie, pas quelque chose uniquement en deux dimensions plaquées sur un
 * cylindre »). A volume of plasma smoke round the tower, from its foot to its top: sheets of smoke at several radii and
 * heights, each an arc twisted round the tower like a volute, turning at its own pace, so they pass before and behind one
 * another. Each is torn by a noise into dense clouds and holes, its edges ragged, its clouds of deep indigo crossed by
 * short strokes of cyan light, lit from one side, a soft cyan halo where the smoke thins. Nothing on the ground, nothing
 * above; the tower and its turning head show through. Built in `holder`'s space round `box` (the building, in that
 * space); returns its frame update.
 */
const NOISE = `
float dfH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float dfN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dfH(i), dfH(i + vec3(1, 0, 0)), f.x), mix(dfH(i + vec3(0, 1, 0)), dfH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dfH(i + vec3(0, 0, 1)), dfH(i + vec3(1, 0, 1)), f.x), mix(dfH(i + vec3(0, 1, 1)), dfH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float dfF(vec3 p) { return 0.5 * dfN(p) + 0.3 * dfN(p * 2.1 + 3.7) + 0.2 * dfN(p * 4.3 + 7.1); }`;

/** One sheet of smoke: `span` its arc's length over its height (for the noise's scale), `seed` its own pattern. */
const sheetMat = (t: { value: number }, seed: number, span: number, flow: number) =>
  new ShaderMaterial({
    uniforms: { uT: t },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
${NOISE}
void main() {
  // the smoke's own churning: its pattern drifts up and along the sheet, folding on itself
  vec3 p = vec3(vUv.x * ${span.toFixed(2)} + vUv.y * 0.6, vUv.y * 1.6 - uT * ${(0.22 * flow).toFixed(3)}, ${seed.toFixed(2)} + uT * 0.07);
  float warp = dfN(p * 1.3 + vec3(0.0, uT * 0.1, 3.0));
  float d = dfF(p * 1.8 + warp * 1.4);
  // ragged edges: the sheet thins out towards its ends and its top and foot, eaten by the noise
  float ends = smoothstep(0.0, 0.42, vUv.x) * smoothstep(1.0, 0.58, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
  d *= 0.55 + 0.6 * ends;
  d -= (1.0 - ends) * 0.35;
  float dense = smoothstep(0.3, 0.7, d);
  // short slanted strokes of cyan light in the thick of it
  vec3 q = p * 1.2;
  float hatch = smoothstep(0.45, 1.0, sin((q.x * 0.5 + q.y * 1.0) * 26.0 + d * 9.0))
    * smoothstep(0.25, 0.4, fract((q.x - q.y * 0.6) * 4.0 + d * 3.0));
  float streak = hatch * smoothstep(0.55, 0.8, d);
  // lit as matter: brighter on the side facing the light, darker in the thick
  vec3 n = faceDirection(vN, vView);
  float lit = 0.55 + 0.55 * max(0.0, dot(n, normalize(vec3(0.5, 0.8, 0.3))));
  vec3 col = mix(vec3(0.2, 0.1, 0.55), vec3(0.06, 0.03, 0.24), smoothstep(0.5, 0.9, d)) * lit;
  col = mix(col, vec3(0.45, 0.85, 1.0), streak * 0.85);
  // the halo: a soft cyan-white glow where the smoke thins at its edges
  float halo = smoothstep(0.28, 0.36, d) * (1.0 - smoothstep(0.36, 0.46, d));
  col += vec3(0.3, 0.6, 0.9) * halo * 0.45;
  float alpha = dense * 0.78 + halo * 0.22 + streak * 0.15;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
}`.replace('faceDirection(vN, vView)', '(gl_FrontFacing ? vN : -vN)'),
  });

/** The sheets: radius (of the field's), foot and top (of the tower's height), arc (turns), twist (turns over its
 * height), turning speed (rad/s, the sign its way). */
const SHEETS: [number, number, number, number, number, number][] = [
  [0.55, 0.0, 0.7, 0.42, 0.18, 0.55],
  [0.62, 0.25, 1.0, 0.36, -0.15, 0.42],
  [0.7, 0.05, 0.55, 0.3, 0.22, -0.38],
  [0.78, 0.35, 0.95, 0.4, 0.2, 0.6],
  [0.85, 0.0, 0.85, 0.33, -0.2, 0.48],
  [0.9, 0.15, 0.6, 0.28, 0.25, -0.52],
  [0.95, 0.5, 1.0, 0.3, 0.16, 0.36],
  [1.0, 0.0, 0.45, 0.35, -0.18, 0.65],
  [1.05, 0.3, 0.9, 0.26, 0.2, -0.44],
  [0.6, 0.45, 0.95, 0.38, -0.22, -0.5],
  [0.74, 0.0, 0.5, 0.45, 0.15, 0.4],
  [0.88, 0.2, 0.75, 0.42, -0.24, 0.58],
  [0.98, 0.05, 0.7, 0.4, 0.2, -0.36],
  [1.08, 0.4, 1.0, 0.32, -0.16, 0.5],
];

export function deflectorField(holder: Object3D, box: Box3, seed: number): (t: number) => void {
  const size = box.getSize(new Vector3());
  const H = size.y;
  const R = 0.62 * Math.max(size.x, size.z);
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const t = { value: 0 };
  const s0 = ((seed * 0.618) % 1) * 40;
  const sheets = SHEETS.map(([rr, foot, top, arc, twist, speed], i) => {
    const r = R * rr;
    const h = H * (top - foot);
    const g = new CylinderGeometry(r, r, h, 40, 12, true, 0, arc * Math.PI * 2);
    // twisted round the tower as it rises, a volute rather than a band
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      const a = (y / h + 0.5) * twist * Math.PI * 2;
      const x = pos.getX(k);
      const z = pos.getZ(k);
      pos.setXYZ(k, x * Math.cos(a) - z * Math.sin(a), y + h / 2 + H * foot, x * Math.sin(a) + z * Math.cos(a));
    }
    g.computeVertexNormals();
    const m = new Mesh(g, sheetMat(t, s0 + i * 7.3, (arc * Math.PI * 2 * r) / Math.max(h, 0.01) * 1.6, 0.8 + 0.4 * ((i * 0.37) % 1)));
    m.userData.noPick = true;
    m.userData.noShadow = true;
    m.renderOrder = 5 + i;
    m.position.set(cx, box.min.y, cz);
    m.rotation.y = i * 2.4;
    holder.add(m);
    return { m, speed, phase: i * 2.4 };
  });
  return (time: number) => {
    t.value = time;
    for (const s of sheets) s.m.rotation.y = s.phase + time * s.speed;
  };
}
