import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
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
    EditorView.updateListener.of((update) => {
      if (update.docChanged) useApp.getState().setCode(language, update.state.doc.toString());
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
    return () => {
      current = false;
      stateMap.set(language, view.state);
    };
  }, [language]);

  return <div ref={host} className={styles.editor} data-testid="code-editor" />;
}
