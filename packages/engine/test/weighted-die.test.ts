import { describe, expect, it } from 'vitest';
import { K } from '../src/constants';
import { rollDie, rollMove } from '../src/rng';
import type { GameState } from '../src/types';

/** How often each face 1-7 comes up in `n` rolls. */
function counts(G: GameState, n: number, roll: (G: GameState) => number) {
  const c = new Array(K.dieSides + 1).fill(0);
  for (let i = 0; i < n; i++) c[roll(G)]++;
  return c.slice(1).map((x) => x / n);
}

describe('weighted die', () => {
  it('rolls fair without the setting, the same as a plain die', () => {
    const a = { rng: 42 } as GameState;
    const b = { rng: 42 } as GameState;
    for (let i = 0; i < 200; i++) expect(rollMove(a)).toBe(rollDie(b));
  });

  it('makes 6 a little rarer and 7 rarer still, never impossible', () => {
    const f = counts({ rng: 7, weightedDie: true } as GameState, 70000, rollMove);
    for (let i = 0; i < 5; i++) expect(f[i]).toBeCloseTo(1 / 6.4, 1);
    expect(f[5]).toBeLessThan(Math.min(...f.slice(0, 5)));
    expect(f[6]).toBeLessThan(f[5]);
    expect(f[6]).toBeGreaterThan(0.07);
  });
});
