import { Mesh, MeshStandardMaterial, ShaderChunk, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { depthFor, signUnitCasts } from './shadowdepth';
import { castDepth, deepenCast } from './unit-shade';

describe('the Thermes\' deeper shadows', () => {
  it('are the Thermes\' alone', () => {
    expect(castDepth({ id: 'bains' })).toBeGreaterThan(1);
    expect(castDepth({ id: 'desert' })).toBeUndefined();
  });

  it('find their place in three\'s shader, under a program of their own', () => {
    const [m, plain] = [new MeshStandardMaterial(), new MeshStandardMaterial()];
    deepenCast(m, 2, () => undefined);
    const shader = { uniforms: {}, fragmentShader: '#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>' };
    m.onBeforeCompile(shader as never, undefined as never);
    expect(ShaderChunk.lights_fragment_begin).not.toContain('castDeeper');
    expect(shader.fragmentShader).toContain('mix( 2.00, 1.0');
    expect(shader.fragmentShader).toContain('shadowIntensity * castDeeper(');
    expect(m.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });

  it('sign the units\' shadow and never the scenery\'s', () => {
    const [mesh, wall] = [new Mesh(undefined, new MeshStandardMaterial()), new Mesh(undefined, new MeshStandardMaterial())];
    signUnitCasts();
    const [unit, scenery] = [depthFor(mesh, mesh.material), depthFor(wall, wall.material, true)];
    const shader = { fragmentShader: ShaderLib.depth.fragmentShader };
    unit.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toMatch(/gl_FragColor\.a = 0\.0;\s*}\s*$/);
    expect(scenery).not.toBe(unit);
    expect(scenery.customProgramCacheKey()).not.toBe(unit.customProgramCacheKey());
  });
});
