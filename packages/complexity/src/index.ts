/**
 * @dryrun/complexity: measures a solution's growth empirically and compares it with the
 * constraint budget. Runtime-agnostic: give it anything with `time` and `countOps`.
 */
export {
  CANDIDATES,
  DEFAULT_FIT,
  TIME_FIT,
  fitComplexity,
  growth,
  predict,
  type FitOptions,
  type FitResult,
  type ModelFit,
  type Point,
} from './fit';
export {
  SHAPE_LABEL,
  analyzeComplexity,
  sizeLadder,
  verdictLabel,
  type AnalyzeOptions,
  type Budget,
  type ComplexityPoint,
  type ComplexityResult,
  type Measurer,
  type Mode,
  type StopReason,
} from './analyze';
