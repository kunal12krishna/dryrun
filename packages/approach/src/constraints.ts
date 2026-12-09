import type { Constraint } from '@dryrun/core';
import { evaluateNumber } from './numbers';

/** `m == grid.length`: two names for the same quantity. */
export interface Alias {
  name: string;
  equals: string;
  raw: string;
}

export interface ParsedConstraints {
  constraints: Constraint[];
  aliases: Alias[];
  /** Lines that aren't bounds, e.g. "s consists of lowercase English letters." */
  notes: string[];
}

const IDENT =
  /^[A-Za-z_][\w.]*(?:\[[^\]]*\])*(?:\.\w+(?:\(\))?)*$|^(?:sum|len|max|min)\([^)]*\)(?:\.\w+)?$/;

const isIdent = (s: string) => IDENT.test(s.trim());

function normalizeLine(line: string): string {
  return line
    .replace(/≤|⩽/g, '<=')
    .replace(/≥|⩾/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/＜/g, '<')
    .replace(/＞/g, '>')
    .replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '') // bullets and list numbers
    .replace(/[.;]\s*$/, '')
    .trim();
}

/**
 * LeetCode statements sometimes break a bound across lines ("1 <= n <=\n10^5").
 * Join a line to the next when it ends with a comparator or the next starts with one.
 */
function joinWrappedLines(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: string[] = [];
  const endsWithCmp = /(<=|>=|==|<|>|≤|≥|=)\s*$/;
  const startsWithCmp = /^(<=|>=|==|<|>|≤|≥)/;
  for (const line of lines) {
    const prev = out.length > 0 ? out[out.length - 1] : undefined;
    if (prev !== undefined && (endsWithCmp.test(prev) || startsWithCmp.test(line))) {
      out[out.length - 1] = `${prev} ${line}`;
    } else {
      out.push(line);
    }
  }
  return out;
}

type Operand =
  { kind: 'num'; value: number; text: string } | { kind: 'vars'; names: string[]; text: string };

/** Interpret one operand. Edge operands may carry prose ("where 1"), so try word-suffixes/prefixes. */
function readOperand(raw: string, edge: 'first' | 'last' | 'middle'): Operand | null {
  const text = raw.trim();
  const words = text.split(/\s+/);
  const candidates: string[] = [];
  if (edge === 'first')
    for (let k = words.length - 1; k >= 0; k--) candidates.push(words.slice(k).join(' '));
  else if (edge === 'last')
    for (let k = words.length; k >= 1; k--) candidates.push(words.slice(0, k).join(' '));
  else candidates.push(text);
  // Prefer the longest candidate that parses, so "2 * 10^5" isn't read as "10^5".
  if (edge === 'first') candidates.reverse();

  const balanced = (c: string) => c.split('(').length === c.split(')').length;
  for (const candidate of candidates) {
    // Bounds often sit inside parentheses: "integer n (1 ≤ n ≤ 2·10^5)".
    const c = balanced(candidate) ? candidate : candidate.replace(/^\(+/, '').replace(/\)+$/, '');
    const value = evaluateNumber(c);
    if (value !== null) return { kind: 'num', value, text: c };
    const names = c.split(',').map((n) => n.trim());
    if (names.length > 0 && names.every(isIdent)) return { kind: 'vars', names, text: c };
  }
  return null;
}

/** Split "1 <= n <= 10^5, 1 <= k <= n" into separate chains while keeping "1 <= m, n <= 300" whole. */
function splitChains(line: string): string[][] {
  const parts = line.split(/(<=|>=|==|!=|<|>|=)/).map((p) => p.trim());
  // parts alternates operand, comparator, operand, ...
  const chains: string[][] = [];
  let current: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i] ?? '';
    const isCmp = i % 2 === 1;
    if (isCmp || i === 0 || i === parts.length - 1) {
      current.push(part);
      continue;
    }
    const pieces = part
      .split(/,|\band\b/)
      .map((p) => p.trim())
      .filter(Boolean);
    const anyNumeric = pieces.some((p) => evaluateNumber(p) !== null);
    if (pieces.length > 1 && anyNumeric) {
      // End the chain at the first piece and start a new one with the rest.
      current.push(pieces[0] ?? '');
      chains.push(current);
      current = [pieces.slice(1).join(', ')];
    } else {
      current.push(part);
    }
  }
  chains.push(current);
  return chains.filter((c) => c.length >= 3);
}

const NODE_RANGE =
  /(?:the\s+)?number\s+of\s+(nodes|vertices|edges|elements)\s+in\s+(?:the\s+)?(tree|linked\s+list|list|graph|array)?.*?\bin\s+the\s+range\s*\[\s*([^,\]]+?)\s*,\s*([^\]]+?)\s*\]/i;

function rangeVariable(what: string, where: string | undefined): string {
  const container = (where ?? '').toLowerCase().replace(/\s+/g, ' ');
  if (container.includes('tree')) return 'tree.nodes';
  if (container.includes('list')) return 'list.nodes';
  if (container.includes('graph')) return `graph.${what.toLowerCase()}`;
  return `number of ${what.toLowerCase()}`;
}

const isInteger = (x: number) => Number.isInteger(x);

/** Parse a constraints section (or a whole statement) into bounds, aliases and notes. */
export function parseConstraints(text: string): ParsedConstraints {
  const constraints: Constraint[] = [];
  const aliases: Alias[] = [];
  const notes: string[] = [];

  for (const original of joinWrappedLines(text)) {
    const line = normalizeLine(original);
    if (/^constraints:?$/i.test(line)) continue;

    const range = NODE_RANGE.exec(line);
    if (range) {
      const min = evaluateNumber(range[3] ?? '');
      const max = evaluateNumber(range[4] ?? '');
      if (min !== null && max !== null) {
        constraints.push({
          variable: rangeVariable(range[1] ?? '', range[2]),
          min,
          max,
          raw: original.trim(),
        });
        continue;
      }
    }

    const chains = splitChains(line);
    if (chains.length === 0) {
      notes.push(original.trim());
      continue;
    }

    let usedLine = false;
    for (const chain of chains) {
      if (parseChain(chain, original.trim(), constraints, aliases)) usedLine = true;
    }
    if (!usedLine) notes.push(original.trim());
  }

  resolveReferences(constraints, aliases);
  return { constraints, aliases, notes };
}

function parseChain(chain: string[], raw: string, out: Constraint[], aliases: Alias[]): boolean {
  let ops = chain.filter((_, i) => i % 2 === 1);
  const operandTexts = chain.filter((_, i) => i % 2 === 0);
  const operands = operandTexts.map((t, i) =>
    readOperand(t, i === 0 ? 'first' : i === operandTexts.length - 1 ? 'last' : 'middle'),
  );
  if (operands.some((o) => o === null) || ops.includes('!=')) return false;
  let ok = operands as Operand[];

  // Equality: alias (m == grid.length) or a fixed value (intervals[i].length == 2).
  if (ops.length === 1 && (ops[0] === '==' || ops[0] === '=')) {
    const [a, b] = ok as [Operand, Operand];
    if (a.kind === 'vars' && b.kind === 'vars') {
      for (const name of a.names) aliases.push({ name, equals: b.names.join(', '), raw });
      return true;
    }
    const vars = a.kind === 'vars' ? a : b.kind === 'vars' ? b : null;
    const num = a.kind === 'num' ? a : b.kind === 'num' ? b : null;
    if (!vars || !num) return false;
    for (const variable of vars.names) out.push({ variable, min: num.value, max: num.value, raw });
    return true;
  }
  if (ops.some((o) => o === '==' || o === '=')) return false;

  // Make every chain ascending: "10^5 >= n >= 1" becomes "1 <= n <= 10^5".
  const descending = ops.every((o) => o === '>' || o === '>=');
  const ascending = ops.every((o) => o === '<' || o === '<=');
  if (!ascending && !descending) return false;
  if (descending) {
    ok = [...ok].reverse();
    ops = [...ops].reverse().map((o) => (o === '>' ? '<' : '<='));
  }

  const first = ok[0] as Operand;
  const last = ok[ok.length - 1] as Operand;
  const strictLow = ops[0] === '<';
  const strictHigh = ops[ops.length - 1] === '<';

  // Which operands are the constrained variables? Middle ones when there are three or more;
  // with two ("n <= 10^5", "k <= n"), the left symbol.
  let variables: string[];
  let low: Operand | null;
  let high: Operand | null;
  if (ok.length >= 3) {
    variables = ok.slice(1, -1).flatMap((o) => (o.kind === 'vars' ? o.names : []));
    if (variables.length !== ok.length - 2 && ok.slice(1, -1).some((o) => o.kind === 'num'))
      return false;
    low = first;
    high = last;
  } else if (first.kind === 'vars') {
    variables = first.names;
    low = null;
    high = last;
  } else if (last.kind === 'vars') {
    variables = last.names;
    low = first;
    high = null;
  } else {
    return false;
  }
  if (variables.length === 0) return false;

  for (const variable of variables) {
    const c: Constraint = { variable, min: -Infinity, max: Infinity, raw };
    if (low?.kind === 'num') c.min = strictLow && isInteger(low.value) ? low.value + 1 : low.value;
    else if (low?.kind === 'vars') c.minRef = low.names.join(', ');
    if (high?.kind === 'num')
      c.max = strictHigh && isInteger(high.value) ? high.value - 1 : high.value;
    else if (high?.kind === 'vars') c.maxRef = high.names.join(', ');
    // Remember strictness against a symbolic bound, e.g. "0 <= edges[i][0] < n".
    if (c.maxRef && strictHigh) c.maxRef = `${c.maxRef} - 1`;
    if (c.minRef && strictLow) c.minRef = `${c.minRef} + 1`;
    out.push(c);
  }
  return true;
}

/** Fill in numeric min/max for symbolic bounds from other constraints and aliases. */
function resolveReferences(constraints: Constraint[], aliases: Alias[]): void {
  const lookup = (name: string, seen = new Set<string>()): Constraint | undefined => {
    if (seen.has(name)) return undefined;
    seen.add(name);
    const direct = constraints.find(
      (c) => c.variable === name && (Number.isFinite(c.max) || Number.isFinite(c.min)),
    );
    if (direct) return direct;
    for (const a of aliases) {
      if (a.name === name) return lookup(a.equals, seen);
      if (a.equals === name) return lookup(a.name, seen);
    }
    return undefined;
  };
  const offset = (ref: string): [string, number] => {
    const m = /^(.*?)\s*([+-])\s*1$/.exec(ref);
    return m ? [m[1] ?? ref, m[2] === '+' ? 1 : -1] : [ref, 0];
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const c of constraints) {
      if (c.maxRef && !Number.isFinite(c.max)) {
        const [name, d] = offset(c.maxRef);
        const target = lookup(name);
        if (target && Number.isFinite(target.max)) c.max = target.max + d;
      }
      if (c.minRef && !Number.isFinite(c.min)) {
        const [name, d] = offset(c.minRef);
        const target = lookup(name);
        if (target && Number.isFinite(target.min)) c.min = target.min + d;
      }
    }
  }
}
