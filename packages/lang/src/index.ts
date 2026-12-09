/**
 * @dryrun/lang: tree-sitter parsing shared by both languages. M1: Python signatures and entry
 * points. C++ signatures arrive in M2, instrumentation in M4.
 */
export {
  createSignatureParser,
  pickEntryPoint,
  type GrammarSource,
  type SignatureParser,
} from './signatures';
export { pythonType } from './python-types';
