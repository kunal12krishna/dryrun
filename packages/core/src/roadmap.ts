/**
 * Which milestone ships which capability. The UI reads this to say "Coming in M#"
 * instead of showing placeholder data. Update it as milestones land.
 */
export type Milestone = 'M0' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7' | 'M8';

export type Capability =
  | 'problem-paste'
  | 'problem-leetcode'
  | 'samples'
  | 'run-python'
  | 'run-cpp'
  | 'complexity'
  | 'approach'
  | 'debug'
  | 'animate'
  | 'share'
  | 'history';

export const CAPABILITY_MILESTONE: Record<Capability, Milestone> = {
  'problem-paste': 'M1',
  'problem-leetcode': 'M7',
  samples: 'M1',
  'run-python': 'M1',
  'run-cpp': 'M2',
  complexity: 'M1',
  approach: 'M6',
  debug: 'M5',
  animate: 'M3',
  share: 'M7',
  history: 'M7',
};

/** Milestones that have shipped. A capability is available when its milestone is listed. */
export const SHIPPED: readonly Milestone[] = ['M0', 'M1'];

export function isAvailable(capability: Capability): boolean {
  return SHIPPED.includes(CAPABILITY_MILESTONE[capability]);
}

export function comingIn(capability: Capability): string {
  return `Coming in ${CAPABILITY_MILESTONE[capability]}`;
}
