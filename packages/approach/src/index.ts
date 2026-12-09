/**
 * @dryrun/approach: the "opening book". M1 ships the deterministic half (constraint parsing and
 * the complexity budget). Signals, the classifier and the hint ladder arrive in M6.
 */
export { evaluateNumber, normalizeArithmetic } from './numbers';
export { parseConstraints, type Alias, type ParsedConstraints } from './constraints';
export { complexityBudget, isSizeVariable, type ComplexityBudget } from './budget';
export { parseProblemText, parseValue, type ParsedProblem } from './statement';
