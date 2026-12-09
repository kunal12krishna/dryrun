import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import { LANGUAGE_LABEL, type Language } from '@dryrun/core';
import { useEffect, useRef } from 'react';
import { scheduleSignatureDetection } from '../services/signatures';
import { useSession } from '../state/session';
import { useApp } from '../state/store';
import { editorHandle } from './handle';
import { loadLanguage } from './languages';
import { dryrunEditorTheme, dryrunHighlighting } from './theme';
import styles from './CodeEditor.module.css';

const PLACEHOLDER: Record<Language, string> = {
  cpp: 'Paste or write your solution, e.g. class Solution { public: int maxArea(vector<int>& height) { … } };',
  python:
    'Paste or write your solution, e.g. class Solution:\n    def maxArea(self, height: List[int]) -> int: …',
};

/** Holds the syntax extension, filled in once the grammar chunk has loaded. */
const syntax = new Compartment();

function extensionsFor(language: Language): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    indentUnit.of('    '),
    bracketMatching(),
    closeBrackets(),
    autocompletion({ activateOnTyping: false }),
    highlightActiveLine(),
    highlightSelectionMatches(),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      // Tab indents. Press Esc, then Tab, to move focus out of the editor (CodeMirror default).
      indentWithTab,
    ]),
    syntax.of([]),
    placeholder(PLACEHOLDER[language]),
    dryrunEditorTheme,
    dryrunHighlighting,
    EditorView.contentAttributes.of({
      'aria-label': `Solution code, ${LANGUAGE_LABEL[language]}. Press Escape then Tab to leave the editor.`,
    }),
    lintGutter(),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return;
      const code = update.state.doc.toString();
      useApp.getState().setCode(language, code);
      scheduleSignatureDetection(language, code);
    }),
  ];
}

/**
 * CodeMirror 6. Each language keeps its own EditorState, so switching language keeps each
 * draft and its undo history.
 */
export default function CodeEditor() {
  const host = useRef<HTMLDivElement>(null);
  const states = useRef(new Map<Language, EditorState>());
  const language = useApp((s) => s.language);
  const epoch = useApp((s) => s.codeEpoch[s.language]);
  const loadedEpochs = useRef(new Map<Language, number>());
  const diagnostics = useSession((s) => s.run.diagnostics);
  const results = useSession((s) => s.run.results);

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({ parent: host.current });
    editorHandle.view = view;
    return () => {
      editorHandle.view = null;
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const view = editorHandle.view;
    if (!view) return;
    // Code replaced from outside (a sample) wins over the saved editor state.
    if (loadedEpochs.current.get(language) !== epoch) {
      states.current.delete(language);
      loadedEpochs.current.set(language, epoch);
    }
    const saved = states.current.get(language);
    view.setState(
      saved ??
        EditorState.create({
          doc: useApp.getState().code[language],
          extensions: extensionsFor(language),
        }),
    );
    let current = true;
    void loadLanguage(language).then((extension) => {
      if (current && editorHandle.view === view) {
        view.dispatch({ effects: syntax.reconfigure(extension) });
      }
    });
    // On the next switch, keep this language's state (and its undo history) for later.
    const stateMap = states.current;
    scheduleSignatureDetection(language, view.state.doc.toString(), 0);
    return () => {
      current = false;
      stateMap.set(language, view.state);
    };
  }, [language, epoch]);

  // Compile errors and runtime errors become inline diagnostics.
  useEffect(() => {
    const view = editorHandle.view;
    if (!view) return;
    const doc = view.state.doc;
    const lineRange = (line: number) => {
      const l = doc.line(Math.min(Math.max(1, line), doc.lines));
      return { from: l.from, to: Math.max(l.from, l.to) };
    };
    const items: CmDiagnostic[] = diagnostics.map((d) => ({
      ...lineRange(d.line),
      severity: d.severity === 'note' ? 'info' : d.severity,
      message: d.message,
    }));
    for (const r of results) {
      const o = r.outcome;
      if ((o.kind === 'runtime-error' || o.kind === 'recursion') && o.line !== undefined) {
        items.push({
          ...lineRange(o.line),
          severity: 'error',
          message: `Example ${r.index + 1}: ${o.message}`,
        });
      }
    }
    view.dispatch(setDiagnostics(view.state, items));
  }, [diagnostics, results, language, epoch]);

  return <div ref={host} className={styles.editor} data-testid="code-editor" />;
}
