import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/**
 * Editor theme built on the design tokens. Syntax colours are kept soft on purpose: the
 * saturated canvas colours (yellow pointer, red blunder…) are reserved for meaning, and the
 * animator will use them for line highlights. The caret is the one exception: yellow, the
 * pointer colour, because the caret is where you are.
 */
export const dryrunEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      color: 'var(--text-primary)',
      backgroundColor: 'var(--bg)',
      fontSize: 'var(--text-base)',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-code)',
      lineHeight: '1.65',
    },
    '.cm-content': { caretColor: 'var(--c-yellow)', padding: '12px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--c-yellow)', borderLeftWidth: '2px' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
      { backgroundColor: 'rgba(88, 196, 221, 0.22)' },
    '.cm-gutters': {
      backgroundColor: 'var(--bg)',
      color: 'var(--text-muted)',
      border: 'none',
      paddingLeft: '8px',
    },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '3ch', padding: '0 12px 0 4px' },
    '.cm-activeLine': { backgroundColor: 'rgba(255, 255, 255, 0.025)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-secondary)' },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
      backgroundColor: 'transparent',
      outline: '1px solid rgba(255, 255, 255, 0.25)',
      borderRadius: '2px',
    },
    '.cm-selectionMatch': { backgroundColor: 'rgba(255, 255, 255, 0.06)' },
    '.cm-placeholder': { color: 'var(--text-muted)', fontStyle: 'normal' },
    '.cm-panels': {
      backgroundColor: 'var(--surface-1)',
      color: 'var(--text-primary)',
      borderColor: 'var(--border)',
    },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
    '.cm-textfield': {
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border-strong)',
      borderRadius: '4px',
    },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border-strong)',
      borderRadius: '4px',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border-strong)',
      borderRadius: '6px',
    },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier], color: '#c4a7f2' },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], color: '#7cccdf' },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName)],
    color: '#ededf2',
    fontWeight: '500',
  },
  { tag: [t.definition(t.variableName)], color: '#ededf2' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#f2b880' },
  { tag: [t.string, t.special(t.string), t.character], color: '#9bd28a' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#6c6c7c', fontStyle: 'italic' },
  { tag: [t.processingInstruction, t.macroName, t.meta], color: '#e48a9a' },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator], color: '#9a9aa8' },
  { tag: [t.propertyName, t.attributeName], color: '#d6d6e0' },
  { tag: t.self, color: '#c4a7f2', fontStyle: 'italic' },
  { tag: t.invalid, color: 'var(--c-red)' },
]);

export const dryrunHighlighting = syntaxHighlighting(highlight);
