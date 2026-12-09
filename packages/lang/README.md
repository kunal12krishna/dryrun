# @dryrun/lang

Tree-sitter parsing shared by both languages. **M1:** Python signatures and entry points. C++ signatures arrive in M2, instrumentation in M4.

## Public API

| Export                                     | What it does                                                                                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSignatureParser(source, languages)` | Loads web-tree-sitter and the grammars from URLs (browser) or bytes (Node).                                                                                                                         |
| `parser.detect(language, code)`            | Every function and method: name, class, parameters with language-neutral `ParamType`s, return type and line. Handles decorators, nested helpers, `Optional[TreeNode]`, `list[list[str]]`, `ListNode | None`. |
| `pickEntryPoint(functions)`                | The method LeetCode would call: the first public method of `Solution`, else the first public function. (Defined in `@dryrun/core` so the main bundle doesn't load tree-sitter.)                     |
| `pythonType(annotation)`                   | Python annotation → `ParamType`.                                                                                                                                                                    |
| `./worker`                                 | The parse worker (ADR 004): `detect` over RPC, so parsing never blocks the main thread.                                                                                                             |

## Tests

7 unit tests against the real Python grammar.

## Limitations

- Parameters without type hints become `unknown`, and complexity analysis asks for hints instead of guessing.
- `Dict`, `Set` and `Tuple` parameters are `unknown` for now.
