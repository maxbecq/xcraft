import { expect, it } from 'vitest';
import { DEFS } from '../data';
import { insideLabel } from './hud-panel';

it('names who is inside by what holds them', () => {
  const by = (t: string) => insideLabel(DEFS[t]);
  expect(['mine', 'recepteur', 'recepteurarme', 'assimilateur', 'puitsdivin'].map(by)).toEqual(Array(5).fill('Mineurs'));
  expect(['fortin', 'conseil', 'grandconseil'].map(by)).toEqual(Array(3).fill('Garnison'));
  expect(['scarabee', 'dirigeable', 'barge'].map(by)).toEqual(Array(3).fill('À bord'));
});
