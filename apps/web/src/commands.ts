import { CAPABILITY_MILESTONE, LANGUAGE_LABEL, isAvailable, type Capability } from '@dryrun/core';
import { useSession } from './state/session';
import { useApp, type AnalysisTab } from './state/store';

export type CommandGroup = 'Analyse' | 'Navigate' | 'Editor' | 'Session' | 'Help';

export interface Command {
  id: string;
  title: string;
  group: CommandGroup;
  shortcut?: string;
  /** Mod+ shortcuts work while typing; plain keys don't unless this is set. */
  allowInText?: boolean;
  /** Only listen for the shortcut while this holds. The palette always lists the command. */
  when?: () => boolean;
  /** If set and not yet shipped, the command explains which milestone brings it. */
  capability?: Capability;
  run: () => void;
}

export interface CommandDeps {
  focusEditor: () => void;
}

const TAB_TITLES: Record<AnalysisTab, string> = {
  approach: 'Approach',
  complexity: 'Complexity',
  debug: 'Debug',
  animate: 'Animate',
};

export function buildCommands({ focusEditor }: CommandDeps): Command[] {
  const app = useApp.getState();
  const other = app.language === 'cpp' ? 'python' : 'cpp';
  const onAnimateTab = () => useApp.getState().activeTab === 'animate';

  const noop = () => undefined;

  return [
    {
      id: 'run-examples',
      title: 'Run examples',
      group: 'Analyse',
      shortcut: 'Mod+Enter',
      allowInText: true,
      capability: app.language === 'cpp' ? 'run-cpp' : 'run-python',
      run: () => void import('./services/actions').then((m) => m.runExamples()),
    },
    {
      id: 'analyse-complexity',
      title: 'Analyse complexity',
      group: 'Analyse',
      capability: 'complexity',
      run: () => void import('./services/actions').then((m) => m.analyseComplexity()),
    },
    {
      id: 'toggle-measure',
      title:
        useSession.getState().complexity.mode === 'time'
          ? 'Measure complexity by operation count'
          : 'Measure complexity by time',
      group: 'Analyse',
      capability: 'complexity',
      run: () => {
        const s = useSession.getState();
        s.setComplexityMode(s.complexity.mode === 'time' ? 'ops' : 'time');
      },
    },
    {
      id: 'start-stress-test',
      title: 'Start stress test',
      group: 'Analyse',
      capability: 'debug',
      run: noop,
    },
    {
      id: 'animate',
      title: 'Animate solution',
      group: 'Analyse',
      capability: 'animate',
      run: noop,
    },
    {
      id: 'switch-language',
      title: `Switch to ${LANGUAGE_LABEL[other]}`,
      group: 'Editor',
      run: () => useApp.getState().setLanguage(other),
    },
    { id: 'focus-editor', title: 'Focus editor', group: 'Editor', run: focusEditor },
    {
      id: 'toggle-problem',
      title: app.problemCollapsed ? 'Show problem' : 'Hide problem',
      group: 'Editor',
      run: () => useApp.getState().toggleProblem(),
    },
    ...(['approach', 'complexity', 'debug', 'animate'] as const).map((tab): Command => ({
      id: `tab-${tab}`,
      title: `Go to ${TAB_TITLES[tab]}`,
      group: 'Navigate',
      run: () => useApp.getState().setActiveTab(tab),
    })),
    {
      id: 'load-sample',
      title: 'Load a sample problem',
      group: 'Session',
      capability: 'samples',
      run: () => useApp.getState().setSamplesOpen(true),
    },
    {
      id: 'paste-problem',
      title: 'Paste a problem',
      group: 'Session',
      capability: 'problem-paste',
      run: () => useApp.getState().setPasteOpen(true),
    },
    { id: 'share', title: 'Copy share link', group: 'Session', capability: 'share', run: noop },
    {
      id: 'play-pause',
      title: 'Play or pause',
      group: 'Analyse',
      shortcut: 'Space',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'step-back',
      title: 'Step back',
      group: 'Analyse',
      shortcut: 'ArrowLeft',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'step-forward',
      title: 'Step forward',
      group: 'Analyse',
      shortcut: 'ArrowRight',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'slower',
      title: 'Slower playback',
      group: 'Analyse',
      shortcut: '[',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'faster',
      title: 'Faster playback',
      group: 'Analyse',
      shortcut: ']',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'toggle-story',
      title: 'Toggle story mode',
      group: 'Analyse',
      capability: 'animate',
      run: noop,
    },
    {
      id: 'theatre',
      title: 'Fullscreen canvas',
      group: 'Analyse',
      shortcut: 'F',
      when: onAnimateTab,
      capability: 'animate',
      run: noop,
    },
    {
      id: 'shortcuts',
      title: 'Show keyboard shortcuts',
      group: 'Help',
      shortcut: '?',
      run: () => useApp.getState().setShortcutsOpen(true),
    },
  ];
}

/** Milestone label for a command that hasn't shipped, or null if it works today. */
export function pendingMilestone(command: Command): string | null {
  if (!command.capability || isAvailable(command.capability)) return null;
  return CAPABILITY_MILESTONE[command.capability];
}

export function executeCommand(command: Command): void {
  const milestone = pendingMilestone(command);
  if (milestone) {
    useApp.getState().notify(`${command.title} arrives in ${milestone}.`);
    return;
  }
  command.run();
}
