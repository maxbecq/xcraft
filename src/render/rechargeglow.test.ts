import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { glow } from './rechargeglow';

describe('shield recharge glow', () => {
  it('lights the body, not the unseen box that catches clicks', () => {
    const model = new Group();
    const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    const proxy = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial({ visible: false }));
    model.add(body, proxy);
    glow(model, 0x9ad8ff, 1);
    expect(body.children.map((o) => o.name)).toEqual(['fx_glow']);
    expect(proxy.children).toHaveLength(0);
  });
});
