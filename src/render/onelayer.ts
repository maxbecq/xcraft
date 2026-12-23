import { type BufferGeometry, type Camera, DoubleSide, type Material, MeshBasicMaterial, type Object3D, type Scene, SkinnedMesh, type WebGLRenderer } from 'three';

/** Pushed back a hair: the picture's own program may land a rounding away from this one's depth. */
const depthOnly = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });

/**
 * A see-through body drawn as one layer: the ground shows through it, never its own far side, the inside of its hood
 * or its other arm. Its depth is laid right before it is drawn, not earlier: what is blended behind it (its light on
 * the ground) is in the picture by then. A method, not an `onBeforeRender` property: clones keep it.
 */
class OneLayer extends SkinnedMesh {
  override onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material): void {
    // Neither the normals' pass (its own material) nor a cloaked or fading copy, which writes no depth.
    if (!material.transparent || !material.depthWrite) return;
    this.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, this.matrixWorld);
    renderer.renderBufferDirect(camera, scene, geometry, depthOnly, this, null as never);
  }
}

/** Draws this rigged see-through model (procRig: one skinned mesh) as one layer. */
export function oneLayer(model: Object3D): void {
  model.traverse((o) => void (o instanceof SkinnedMesh && Object.setPrototypeOf(o, OneLayer.prototype)));
}
