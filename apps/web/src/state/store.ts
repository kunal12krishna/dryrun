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
  activeTab: AnalysisTab;
  problemCollapsed: boolean;
  /** Width of the left (problem + editor) column as a fraction of the window. */
  leftFraction: number;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  toast: Toast | null;

  setLanguage: (language: Language) => void;
  setCode: (language: Language, code: string) => void;
  setActiveTab: (tab: AnalysisTab) => void;
  toggleProblem: () => void;
  setLeftFraction: (fraction: number) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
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
  activeTab: 'approach',
  problemCollapsed: false,
  leftFraction: 0.5,
  paletteOpen: false,
  shortcutsOpen: false,
  toast: null,

  setLanguage: (language) => set({ language }),
  setCode: (language, code) => set((s) => ({ code: { ...s.code, [language]: code } })),
  setActiveTab: (activeTab) => set({ activeTab }),
  toggleProblem: () => set((s) => ({ problemCollapsed: !s.problemCollapsed })),
  setLeftFraction: (f) => set({ leftFraction: clampLeftFraction(f) }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen, shortcutsOpen: false }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen, paletteOpen: false }),
  notify: (message) => set({ toast: { id: ++toastId, message } }),
  dismissToast: () => set({ toast: null }),
}));
