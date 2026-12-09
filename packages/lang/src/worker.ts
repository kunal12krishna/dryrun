/// <reference lib="webworker" />
import { expose, type DetectedFunction, type Language, type MethodSpec } from '@dryrun/core';
import runtimeUrl from 'web-tree-sitter/web-tree-sitter.wasm?url';
import pythonGrammarUrl from 'tree-sitter-python/tree-sitter-python.wasm?url';
import { createSignatureParser, type SignatureParser } from './signatures';

/** The parse worker's API (ADR 004). Parsing never blocks the main thread. */
export type ParseApi = {
  detect: MethodSpec<{ language: Language; code: string }, DetectedFunction[]>;
};

declare const self: DedicatedWorkerGlobalScope;

let parser: Promise<SignatureParser> | null = null;
const getParser = () =>
  (parser ??= createSignatureParser({
    runtime: () => new URL(runtimeUrl, self.location.href).href,
    grammar: (language) => {
      if (language !== 'python') throw new Error('C++ signature detection arrives in M2.');
      return new URL(pythonGrammarUrl, self.location.href).href;
    },
  }));

expose<ParseApi>(self, {
  async detect({ language, code }) {
    if (language !== 'python') return [];
    return (await getParser()).detect(language, code);
  },
});
