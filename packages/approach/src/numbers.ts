/**
 * Evaluates the numeric expressions found in competitive-programming constraints:
 * `10^5`, `10⁵`, `1e5`, `2 * 10^5`, `2×10^5`, `10**9 + 7`, `-2^31`, `2^31 - 1`, `1,000`, `5·10^4`.
 * Returns null for anything else, so callers can treat the text as a symbol (`nums.length`).
 */

const SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-',
};

/** Rewrite typography into plain ASCII arithmetic: superscripts, unicode minus, ×, ·, **. */
export function normalizeArithmetic(text: string): string {
  let out = text;
  // Thousands separators: repeat because each pass consumes the digit before the comma.
  for (let prev = ''; prev !== out;) {
    prev = out;
    out = out.replace(/(\d),(\d{3})(?!\d)/, '$1$2');
  }
  return out
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => `^${m.replace(/./g, (c) => SUPERSCRIPTS[c] ?? '')}`)
    .replace(/[−–]/g, '-')
    .replace(/[×·✕]/g, '*')
    .replace(/\*\*/g, '^');
}

type Token = { kind: 'num'; value: number } | { kind: 'op'; value: string };

function tokenize(text: string): Token[] | null {
  const tokens: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([-+*/^()]))/y;
  let pos = 0;
  const src = text.trim();
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) return null;
    if (m[1] !== undefined) tokens.push({ kind: 'num', value: Number(m[1]) });
    else if (m[2] !== undefined) tokens.push({ kind: 'op', value: m[2] });
    pos = re.lastIndex;
    while (pos < src.length && /\s/.test(src.charAt(pos))) pos++;
  }
  return tokens;
}

/** Recursive descent: expr = term (('+'|'-') term)*; term = unary (('*'|'/') unary)*;
 * unary = '-' unary | power; power = atom ('^' unary)?; atom = num | '(' expr ')'. */
export function evaluateNumber(input: string): number | null {
  const tokens = tokenize(normalizeArithmetic(input));
  if (!tokens || tokens.length === 0) return null;
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (v: string) => {
    const t = peek();
    return t?.kind === 'op' && t.value === v;
  };

  const atom = (): number | null => {
    const t = peek();
    if (!t) return null;
    if (t.kind === 'num') {
      i++;
      return t.value;
    }
    if (t.value === '(') {
      i++;
      const v = expr();
      if (v === null || !isOp(')')) return null;
      i++;
      return v;
    }
    return null;
  };
  const power = (): number | null => {
    const base = atom();
    if (base === null) return null;
    if (isOp('^')) {
      i++;
      const exp = unary();
      return exp === null ? null : base ** exp;
    }
    return base;
  };
  const unary = (): number | null => {
    if (isOp('-')) {
      i++;
      const v = unary();
      return v === null ? null : -v;
    }
    if (isOp('+')) {
      i++;
      return unary();
    }
    return power();
  };
  const term = (): number | null => {
    let v = unary();
    while (v !== null && (isOp('*') || isOp('/'))) {
      const op = peek()?.value;
      i++;
      const r = unary();
      if (r === null) return null;
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number | null => {
    let v = term();
    while (v !== null && (isOp('+') || isOp('-'))) {
      const op = peek()?.value;
      i++;
      const r = term();
      if (r === null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };

  const value = expr();
  return value !== null && i === tokens.length && Number.isFinite(value) ? value : null;
}
