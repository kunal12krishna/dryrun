import type { ParamType } from '@dryrun/core';

const unknown = (text: string): ParamType => ({ kind: 'unknown', text });

/** Strip `Optional[...]`, `X | None`, quotes and whitespace. */
function unwrapOptional(text: string): string {
  let t = text.trim().replace(/^['"]|['"]$/g, '');
  const optional = /^(?:typing\.)?Optional\[(.*)\]$/.exec(t);
  if (optional?.[1]) t = optional[1].trim();
  t = t.replace(/\s*\|\s*None$/, '').replace(/^None\s*\|\s*/, '');
  return t;
}

/** Map a Python annotation (as written) to a ParamType. */
export function pythonType(annotation: string | undefined): ParamType {
  if (!annotation) return unknown('no type hint');
  const t = unwrapOptional(annotation);
  switch (t) {
    case 'int':
      return { kind: 'int', bits: 64 };
    case 'float':
      return { kind: 'float' };
    case 'bool':
      return { kind: 'bool' };
    case 'str':
      return { kind: 'string' };
    case 'None':
      return { kind: 'void' };
    case 'ListNode':
      return { kind: 'listnode' };
    case 'TreeNode':
      return { kind: 'treenode' };
  }
  const list = /^(?:typing\.)?(?:List|list|Sequence)\[(.*)\]$/.exec(t);
  if (list?.[1]) {
    const inner = pythonType(list[1]);
    return inner.kind === 'unknown' ? unknown(t) : { kind: 'array', of: inner };
  }
  return unknown(t);
}
