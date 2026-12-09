import type { EditorView } from '@codemirror/view';

/**
 * The live editor view, if mounted. The editor is lazy-loaded, so the rest of the app reaches
 * it through this handle instead of a React ref.
 */
export const editorHandle: { view: EditorView | null } = { view: null };

export function focusEditor(): void {
  editorHandle.view?.focus();
}
