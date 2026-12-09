import { describe, expect, it } from 'vitest';
import { CAPABILITY_MILESTONE, comingIn, isAvailable } from './roadmap';

describe('roadmap', () => {
  it('marks nothing beyond M0 as available yet', () => {
    for (const capability of Object.keys(
      CAPABILITY_MILESTONE,
    ) as (keyof typeof CAPABILITY_MILESTONE)[]) {
      expect(isAvailable(capability)).toBe(false);
    }
  });

  it('names the milestone in the message', () => {
    expect(comingIn('animate')).toBe('Coming in M3');
  });
});
