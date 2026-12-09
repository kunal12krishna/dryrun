import type { Language } from '@dryrun/core';
import { create } from 'zustand';

export type AnalysisTab = 'approach' | 'complexity' | 'debug' | 'animate';

export const ANALYSIS_TABS: readonly AnalysisTab[] = ['approach', 'complexity', 'debug', 'animate'];

export interface Toast {
  id: number;
  message: string;
}

interface AppState {
  language: Language;
  code: Record<Language, string>;
  /** Bumped when code is replaced from outside the editor (samples, share links). */
  codeEpoch: Record<Language, number>;
  activeTab: AnalysisTab;
  problemCollapsed: boolean;
  /** Width of the left (problem + editor) column as a fraction of the window. */
  leftFraction: number;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  pasteOpen: boolean;
  samplesOpen: boolean;
  toast: Toast | null;

  setLanguage: (language: Language) => void;
  setCode: (language: Language, code: string) => void;
  /** Replace the editor's contents for a language, e.g. when loading a sample. */
  loadCode: (language: Language, code: string) => void;
  setActiveTab: (tab: AnalysisTab) => void;
  toggleProblem: () => void;
  setLeftFraction: (fraction: number) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setPasteOpen: (open: boolean) => void;
  setSamplesOpen: (open: boolean) => void;
  notify: (message: string) => void;
  dismissToast: () => void;
}

export const MIN_LEFT_FRACTION = 0.3;
export const MAX_LEFT_FRACTION = 0.7;

export const clampLeftFraction = (f: number) =>
  Math.min(MAX_LEFT_FRACTION, Math.max(MIN_LEFT_FRACTION, f));

let toastId = 0;

export const useApp = create<AppState>()((set) => ({
  language: 'cpp',
  code: { cpp: '', python: '' },
  codeEpoch: { cpp: 0, python: 0 },
  activeTab: 'approach',
  problemCollapsed: false,
  leftFraction: 0.5,
  paletteOpen: false,
  shortcutsOpen: false,
  pasteOpen: false,
  samplesOpen: false,
  toast: null,

  setLanguage: (language) => set({ language }),
  setCode: (language, code) => set((s) => ({ code: { ...s.code, [language]: code } })),
  loadCode: (language, code) =>
    set((s) => ({
      code: { ...s.code, [language]: code },
      codeEpoch: { ...s.codeEpoch, [language]: s.codeEpoch[language] + 1 },
    })),
  setActiveTab: (activeTab) => set({ activeTab }),
  toggleProblem: () => set((s) => ({ problemCollapsed: !s.problemCollapsed })),
  setLeftFraction: (f) => set({ leftFraction: clampLeftFraction(f) }),
  setPaletteOpen: (paletteOpen) =>
    set({ paletteOpen, shortcutsOpen: false, pasteOpen: false, samplesOpen: false }),
  setShortcutsOpen: (shortcutsOpen) =>
    set({ shortcutsOpen, paletteOpen: false, pasteOpen: false, samplesOpen: false }),
  setPasteOpen: (pasteOpen) =>
    set({ pasteOpen, paletteOpen: false, shortcutsOpen: false, samplesOpen: false }),
  setSamplesOpen: (samplesOpen) =>
    set({ samplesOpen, paletteOpen: false, shortcutsOpen: false, pasteOpen: false }),
  notify: (message) => set({ toast: { id: ++toastId, message } }),
  dismissToast: () => set({ toast: null }),
}));
