import { describe, expect, it } from 'vitest';
import { nileMended } from './effects';
import { DEFS } from '../data';
import type { Entity } from '../sim/world';

const unit = (type: string, hp = 50, maxHp = 100) => ({ type, def: DEFS[type], hp, maxHp }) as unknown as Entity;

describe('the Fontaine du Nil motes (backlog 420)', () => {
  it('show only on wounded infantry, gods and uprooted Yggdrasills', () => {
    expect(nileMended(unit('minotaure'))).toBe(true);
    expect(nileMended(unit('osiris'))).toBe(true);
    expect(nileMended(unit('protecteurmob'))).toBe(true);
    expect(nileMended(unit('minotaure', 100))).toBe(false);
    expect(nileMended(unit('minotaure', 0))).toBe(false);
    expect(nileMended(unit('sphinx'))).toBe(true);
    expect(nileMended({ ...unit('sphinx'), statue: 100 })).toBe(false); // in stone, a heavy machine nothing heals
    expect(nileMended(unit('scarabee'))).toBe(false);
    expect(nileMended(unit('fontaine'))).toBe(false);
  });
});
