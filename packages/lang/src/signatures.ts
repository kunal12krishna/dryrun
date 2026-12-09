import type { DetectedFunction, DetectedParam, Language } from '@dryrun/core';
import { Language as TSLanguage, Parser, type Node } from 'web-tree-sitter';
import { pythonType } from './python-types';

/**
 * Where the tree-sitter wasm files come from. The browser passes URLs served by Vite; Node tests
 * pass file bytes. Keeping this injectable makes the package environment-agnostic.
 */
export interface GrammarSource {
  runtime: () => Promise<Uint8Array> | Uint8Array | string;
  grammar: (language: Language) => Promise<Uint8Array> | Uint8Array | string;
}

export interface SignatureParser {
  /** Every function and method that could be an entry point, in source order. */
  detect(language: Language, code: string): DetectedFunction[];
}

let initialised: Promise<void> | null = null;

export async function createSignatureParser(
  source: GrammarSource,
  languages: Language[] = ['python'],
): Promise<SignatureParser> {
  initialised ??= (async () => {
    const runtime = await source.runtime();
    await Parser.init(
      typeof runtime === 'string'
        ? { locateFile: () => runtime }
        : { wasmBinary: runtime.slice().buffer },
    );
  })();
  await initialised;

  const parsers = new Map<Language, Parser>();
  for (const language of languages) {
    const parser = new Parser();
    parser.setLanguage(await TSLanguage.load(await source.grammar(language)));
    parsers.set(language, parser);
  }

  return {
    detect(language, code) {
      const parser = parsers.get(language);
      if (!parser) throw new Error(`No grammar loaded for ${language}.`);
      const tree = parser.parse(code);
      if (!tree) return [];
      try {
        if (language === 'python') return detectPython(tree.rootNode);
        throw new Error('C++ signature detection arrives in M2.');
      } finally {
        tree.delete();
      }
    },
  };
}

function detectPython(root: Node): DetectedFunction[] {
  const out: DetectedFunction[] = [];
  const visit = (node: Node, className: string | undefined, depth: number) => {
    for (const child of node.namedChildren) {
      const def =
        child.type === 'decorated_definition' ? child.childForFieldName('definition') : child;
      if (!def) continue;
      if (def.type === 'class_definition') {
        const body = def.childForFieldName('body');
        // Only top-level classes; LeetCode's ListNode/TreeNode helpers have no entry points.
        if (body && depth === 0) visit(body, def.childForFieldName('name')?.text, depth + 1);
      } else if (def.type === 'function_definition') {
        const fn = pythonFunction(def, className);
        if (fn) out.push(fn);
      }
    }
  };
  visit(root, undefined, 0);
  return out;
}

function pythonFunction(def: Node, className: string | undefined): DetectedFunction | null {
  const name = def.childForFieldName('name')?.text;
  const paramsNode = def.childForFieldName('parameters');
  if (!name || !paramsNode) return null;
  const params: DetectedParam[] = [];
  for (const p of paramsNode.namedChildren) {
    let pname: string | undefined;
    let typeText: string | undefined;
    if (p.type === 'identifier') pname = p.text;
    else if (p.type === 'typed_parameter' || p.type === 'typed_default_parameter') {
      pname = (p.childForFieldName('name') ?? p.namedChildren.find((c) => c.type === 'identifier'))
        ?.text;
      typeText = p.childForFieldName('type')?.text;
    } else if (p.type === 'default_parameter') pname = p.childForFieldName('name')?.text;
    else continue; // *args, **kwargs, / and * markers aren't LeetCode inputs
    if (!pname) continue;
    if (className && params.length === 0 && (pname === 'self' || pname === 'cls')) continue;
    params.push({ name: pname, type: pythonType(typeText), typeText: typeText ?? '' });
  }
  const returnTypeText = def.childForFieldName('return_type')?.text ?? '';
  return {
    language: 'python',
    name,
    ...(className ? { className } : {}),
    params,
    returnType: returnTypeText
      ? pythonType(returnTypeText)
      : { kind: 'unknown', text: 'no return type hint' },
    returnTypeText,
    line: def.startPosition.row + 1,
  };
}

export { pickEntryPoint } from '@dryrun/core';
