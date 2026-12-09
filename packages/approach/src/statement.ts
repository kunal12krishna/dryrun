import type { Example, JsonValue, Problem } from '@dryrun/core';
import { parseConstraints, type ParsedConstraints } from './constraints';

export interface ParsedProblem {
  problem: Problem;
  parsed: ParsedConstraints;
}

/** Read a LeetCode-style value: JSON, plus Python spellings (True/False/None, single quotes). */
export function parseValue(text: string): JsonValue | undefined {
  const t = text.trim().replace(/[.,;]$/, '');
  try {
    return JSON.parse(t) as JsonValue;
  } catch {
    // fall through
  }
  const pythonish = t
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/'([^'\\]*)'/g, (_, inner: string) => JSON.stringify(inner));
  try {
    return JSON.parse(pythonish) as JsonValue;
  } catch {
    return undefined;
  }
}

/** Split `nums = [2,7], target = 9` at commas that aren't inside brackets or quotes. */
function splitAssignments(text: string): { name: string; value: JsonValue }[] | null {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if ('[{('.includes(ch)) depth++;
    else if (']})'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0 && /^\s*[A-Za-z_]\w*\s*=/.test(text.slice(i + 1))) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  const out: { name: string; value: JsonValue }[] = [];
  for (const part of parts) {
    const m = /^\s*([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/.exec(part);
    if (!m) return null;
    const value = parseValue(m[2] ?? '');
    if (value === undefined) return null;
    out.push({ name: m[1] ?? '', value });
  }
  return out;
}

const EXAMPLE_START = /^\s*Example\s*\d*\s*:?\s*$/i;
const CONSTRAINTS_START = /^\s*Constraints\s*:?\s*$/i;
const FOLLOW_UP = /^\s*(Follow[- ]?up|Note)\s*:/i;

/**
 * Forgiving parse of a pasted problem: title (first line), statement, examples
 * ("Input: … Output: …"), and the constraints section. Anything unparsed stays in the statement.
 */
export function parseProblemText(text: string): ParsedProblem {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const firstContent = lines.findIndex((l) => l.trim() !== '');
  const title = (lines[firstContent] ?? 'Untitled problem').trim().replace(/^\d+\.\s*/, '');
  const body = lines.slice(firstContent + 1);

  const statement: string[] = [];
  const exampleBlocks: string[][] = [];
  const constraintLines: string[] = [];
  let section: 'statement' | 'example' | 'constraints' | 'followup' = 'statement';
  for (const line of body) {
    if (EXAMPLE_START.test(line) || /^\s*Example\s*\d+\s*:/i.test(line)) {
      section = 'example';
      exampleBlocks.push([]);
      const rest = line.replace(/^\s*Example\s*\d*\s*:?/i, '').trim();
      if (rest) exampleBlocks[exampleBlocks.length - 1]?.push(rest);
      continue;
    }
    if (CONSTRAINTS_START.test(line)) {
      section = 'constraints';
      continue;
    }
    if (FOLLOW_UP.test(line)) section = 'followup';
    // LeetCode pastes include a difficulty line under the title.
    if (
      section === 'statement' &&
      statement.every((l) => !l.trim()) &&
      /^\s*(Easy|Medium|Hard)\s*$/.test(line)
    )
      continue;
    if (section === 'example') exampleBlocks[exampleBlocks.length - 1]?.push(line);
    else if (section === 'constraints') constraintLines.push(line);
    else statement.push(line);
  }

  const examples: Example[] = [];
  for (const block of exampleBlocks) {
    const joined = block.join('\n');
    const input = /Input\s*:\s*([\s\S]*?)(?=\n\s*Output\s*:|$)/i.exec(joined)?.[1]?.trim();
    const output = /Output\s*:\s*([\s\S]*?)(?=\n\s*(Explanation|Input)\s*:|\n\s*\n|$)/i
      .exec(joined)?.[1]
      ?.trim();
    if (!input) continue;
    const inputs = splitAssignments(input.replace(/\n/g, ' '));
    if (!inputs) continue;
    const expected = output !== undefined ? parseValue(output.replace(/\n/g, ' ')) : undefined;
    examples.push({ inputs, ...(expected !== undefined ? { expected } : {}), raw: joined.trim() });
  }

  // No "Constraints:" header? Fall back to scanning the whole statement for bounds.
  const parsed = parseConstraints(
    constraintLines.length > 0 ? constraintLines.join('\n') : statement.join('\n'),
  );
  if (constraintLines.length === 0) parsed.notes = [];

  return {
    problem: {
      source: 'paste',
      title,
      statement: statement.join('\n').trim(),
      constraints: parsed.constraints,
      examples,
    },
    parsed,
  };
}
