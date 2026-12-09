import { useMemo } from 'react';
import { buildCommands } from './commands';
import { AnalysisPanel } from './components/AnalysisPanel';
import { CommandPalette } from './components/CommandPalette';
import { EditorPanel } from './components/EditorPanel';
import { PasteDialog } from './components/PasteDialog';
import { ProblemPanel } from './components/ProblemPanel';
import { RuntimeStatus } from './components/RuntimeStatus';
import { SamplesDialog } from './components/SamplesDialog';
import { ShortcutsOverlay } from './components/ShortcutsOverlay';
import { Splitter } from './components/Splitter';
import { Toaster } from './components/Toaster';
import { TopBar } from './components/TopBar';
import { focusEditor } from './editor/handle';
import { useGlobalShortcuts } from './lib/useGlobalShortcuts';
import { useSession } from './state/session';
import { useApp } from './state/store';
import styles from './App.module.css';

export function App() {
  const leftFraction = useApp((s) => s.leftFraction);
  // Command titles depend on these ("Switch to Python", "Hide problem"), so rebuild on change.
  const language = useApp((s) => s.language);
  const problemCollapsed = useApp((s) => s.problemCollapsed);
  const measure = useSession((s) => s.complexity.mode);
  const commands = useMemo(
    () => buildCommands({ focusEditor }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildCommands reads these from the store
    [language, problemCollapsed, measure],
  );
  useGlobalShortcuts(commands);

  return (
    <div className={styles.app}>
      <TopBar />
      <RuntimeStatus />
      <main
        className={styles.workspace}
        style={{ gridTemplateColumns: `${leftFraction}fr 1px ${1 - leftFraction}fr` }}
      >
        <div className={styles.left}>
          <ProblemPanel />
          <EditorPanel />
        </div>
        <Splitter />
        <AnalysisPanel />
      </main>
      <CommandPalette commands={commands} />
      <ShortcutsOverlay />
      <PasteDialog />
      <SamplesDialog />
      <Toaster />
    </div>
  );
}
