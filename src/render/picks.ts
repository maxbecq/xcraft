import { BackSide, DoubleSide, FrontSide, type BufferGeometry, type InstancedMesh, type Material, type Object3D, type SkinnedMesh, type WebGLRenderer } from 'three';

/** What three notes on a material when it picks its program (WebGLRenderer, getProgram and updateCommonMaterialProperties). */
const NOTED = [
  'currentProgram', 'uniformsList', 'environment', 'fog', 'envMap', 'envMapRotation', 'needsLights', 'numLightProbeGrids', 'outputColorSpace', 'toneMapping',
  'batching', 'batchingColor', 'instancing', 'instancingColor', 'instancingMorph', 'skinning', 'morphTargets', 'morphNormals', 'morphColors', 'morphTargetsCount',
  'numClippingPlanes', 'numIntersection', 'vertexAlphas', 'vertexTangents',
] as const;
type Notes = Partial<Record<(typeof NOTED)[number] | 'uniforms' | 'lightsStateVersion', unknown>>;
interface Picks {
  /** The material's version and side when last drawn. */
  seen: number;
  side: number;
  /** Drawn in two passes, back then front: three counts its version up before each. */
  paired: boolean;
  by: Map<number, Notes>;
}
type Props = Notes & { __version?: number; picks?: Picks };

/** What a draw changes in the program of one material: the side drawn, the kind of object, the geometry's extras, its cuts. */
function kind(material: Material, object: Object3D, geometry: BufferGeometry): number {
  const i = object as InstancedMesh;
  const a = geometry.attributes;
  const m = geometry.morphAttributes;
  return material.side | (i.isInstancedMesh ? 4 : 0) | (i.isInstancedMesh && i.instanceColor ? 8 : 0) | (i.isInstancedMesh && i.morphTexture ? 16 : 0) | ((object as SkinnedMesh).isSkinnedMesh ? 32 : 0)
    | (a.tangent ? 64 : 0) | (a.color?.itemSize === 4 ? 128 : 0) | (m.normal ? 256 : 0) | (m.color ? 512 : 0) | ((material.clippingPlanes?.length ?? 0) << 10) | ((m.position?.length ?? 0) << 16);
}

/**
 * three keeps one program per material, the last picked: drawn on another kind of object (the contact shadows' one
 * material, over the whole scene) or in two passes (a see-through leaf, back then front), it is picked again each time,
 * a list of some 200 settings made and thrown away, 36 times a frame: 15 MB a second (backlog 680). What three noted for
 * each kind is kept here and given back to it before the draw. Its own checks run after, on what was given back: lights,
 * fog or cuts changed, it picks again. The same programs, the same draws in the same order: the same picture.
 */
export function keepPicks(renderer: WebGLRenderer): void {
  const draw = renderer.renderBufferDirect;
  let lastMaterial: Material | null = null;
  let lastObject: Object3D | null = null;
  renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    const p = renderer.properties.get(material) as Props;
    const c = (p.picks ??= { seen: -1, side: -1, paired: false, by: new Map() });
    if (material.version !== c.seen) {
      // Counted up by three alone, for one of the two passes: once more than when last drawn. Otherwise the material changed.
      const pass = material.version === c.seen + 1 && material.transparent && !material.forceSinglePass && material.side !== DoubleSide;
      const front = pass && material.side === FrontSide && c.side === BackSide && lastMaterial === material && lastObject === object;
      if (front) c.paired = true;
      else if (!(pass && material.side === BackSide && c.paired)) {
        c.paired = false;
        c.by.clear();
      }
    }
    const k = kind(material, object, geometry);
    const had = c.by.get(k);
    // (the uniforms are the material's, one set for all: another program compiled since, or other lights wired in, void it)
    if (had && had.uniforms === p.uniforms && (!p.needsLights || had.lightsStateVersion === p.lightsStateVersion)) {
      if (had.currentProgram !== p.currentProgram || had.uniformsList !== p.uniformsList) for (const f of NOTED) p[f] = had[f];
      p.__version = material.version;
    }
    draw(camera, scene, geometry, material, object, group);
    c.seen = material.version;
    c.side = material.side;
    lastMaterial = material;
    lastObject = object;
    const note = had ?? {};
    if (!had) c.by.set(k, note);
    if (note.currentProgram !== p.currentProgram || note.uniformsList !== p.uniformsList || note.uniforms !== p.uniforms || note.lightsStateVersion !== p.lightsStateVersion) {
      for (const f of NOTED) note[f] = p[f];
      note.uniforms = p.uniforms;
      note.lightsStateVersion = p.lightsStateVersion;
    }
  };
}
