import { describe, expect, it } from 'vitest';
import { type Faction, FACTIONS } from '../data';
import { techTree } from './techtree';

const tree = (f: Faction, full = true) => techTree(FACTIONS[f].buildable, full);
const node = (f: Faction, t: string) => tree(f).find((n) => n.t === t)!;

describe('build tree from data.ts', () => {
  it('every side has a tree whose links point at earlier steps', () => {
    for (const f of Object.keys(FACTIONS) as Faction[]) {
      const ns = tree(f);
      const at = new Map(ns.map((n) => [n.t, n]));
      for (const t of FACTIONS[f].buildable) expect(at.get(t)?.kind).toBe('button');
      for (const n of ns) for (const r of [...n.needs, ...n.any]) expect(at.get(r)!.depth).toBeLessThan(n.depth);
      // No two nodes on the same spot.
      expect(new Set(ns.map((n) => `${n.depth}:${n.row}`)).size).toBe(ns.length);
    }
  });

  it('Z: the Pod with its add-ons, the centres behind it, the Intelligence suprême from the Intelligence', () => {
    expect(node('z', 'plateforme')).toMatchObject({ kind: 'addon', from: 'pod', depth: 1 });
    expect(node('z', 'tourelle')).toMatchObject({ kind: 'addon', from: 'pod' });
    for (const c of ['centresocles', 'armement', 'centrerecherche']) expect(node('z', c).needs).toEqual(['pod']);
    const sup = node('z', 'supreme');
    expect(sup).toMatchObject({ kind: 'morph', from: 'intelligence', depth: 2 });
    expect(sup.needs).toEqual(expect.arrayContaining(['intelligence', 'centresocles', 'armement', 'centrerecherche']));
    expect(node('z', 'optimisation').needs).toEqual(['supreme']);
    // Adrien 30/12: the Nid after the Tanière and the Intelligence suprême; the Centre K evolved, out of the build list.
    expect(node('z', 'nid').needs).toEqual(['centresocles', 'supreme']);
  });

  it('Humains: the Grand Conseil evolved from the Conseil; the Tour needs a Forge or an Alchimisterie', () => {
    expect(node('humains', 'grandconseil')).toMatchObject({ kind: 'morph', from: 'conseil' });
    expect(node('humains', 'marche').needs).toEqual(['grandconseil']);
    expect(node('humains', 'tour').any).toEqual(['forge', 'alchimisterie']);
  });

  it('Isdaris: the Trône at the end of the Portail line', () => {
    expect(node('isdaris', 'trone').needs).toEqual(['orbecommandement']);
    expect(node('isdaris', 'trone').depth).toBe(3);
  });

  it('Dieux: the gods a building needs, linked to the Asgaard that summons them', () => {
    expect(node('dieux', 'thor')).toMatchObject({ kind: 'unit', from: 'asgaard', depth: 1 });
    // Osiris: two of Odin, Athéna, Isis (data.ts), themselves after one of the first gods.
    expect(node('dieux', 'osiris')).toMatchObject({ kind: 'unit', from: 'asgaard', depth: 3, any: ['odin', 'athena', 'isis'], count: 2 });
    expect(node('dieux', 'fontaine').needs).toEqual(['osiris']);
    expect(node('dieux', 'temple').any).toEqual(['thor', 'seth', 'apollon']);
    expect(node('dieux', 'temple')).toMatchObject({ depth: 2, count: 1 });
  });

  it('the desktop tree (not full) keeps to buildings and morphs, as it was', () => {
    const ns = tree('z', false);
    expect(ns.some((n) => n.kind === 'addon' || n.kind === 'unit' || n.any.length)).toBe(false);
    expect(ns.find((n) => n.t === 'supreme')).toMatchObject({ kind: 'morph', from: 'intelligence' });
    expect(tree('dieux', false).every((n) => n.depth === 0)).toBe(true);
  });
});
