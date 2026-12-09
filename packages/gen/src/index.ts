/**
 * @dryrun/gen: input generators driven by a function's signature and the problem's constraints.
 * Shrinkers (for Why-wrong) arrive in M5.
 */
export { Rng } from './random';
export {
  SHAPE_LABEL,
  generateInput,
  planInputs,
  type InputPlan,
  type ParamPlan,
  type Range,
  type Shape,
} from './plan';
