import { describe, expect, it } from 'vitest';
import { CAPABILITY_MILESTONE, SHIPPED, comingIn, isAvailable } from './roadmap';

describe('roadmap', () => {
  it('marks exactly the shipped milestones as available', () => {
    for (const capability of Object.keys(
      CAPABILITY_MILESTONE,
    ) as (keyof typeof CAPABILITY_MILESTONE)[]) {
      expect(isAvailable(capability)).toBe(SHIPPED.includes(CAPABILITY_MILESTONE[capability]));
    }
  });

  it('ships M1: Python running, complexity, paste and samples', () => {
    expect(
      ['run-python', 'complexity', 'problem-paste', 'samples'].every((c) =>
        isAvailable(c as never),
      ),
    ).toBe(true);
    expect(isAvailable('run-cpp')).toBe(false);
  });

  it('names the milestone in the message', () => {
    expect(comingIn('animate')).toBe('Coming in M3');
  });
});
