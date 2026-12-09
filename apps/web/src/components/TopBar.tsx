import {
  CAPABILITY_MILESTONE,
  LANGUAGE_LABEL,
  comingIn,
  isAvailable,
  type Language,
} from '@dryrun/core';
import { useApp } from '../state/store';
import { Button } from './Button';
import { Kbd } from './Kbd';
import { Logo } from './Logo';
import styles from './TopBar.module.css';

const LANGUAGES: Language[] = ['cpp', 'python'];

export function TopBar() {
  const language = useApp((s) => s.language);
  const setLanguage = useApp((s) => s.setLanguage);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);
  const notify = useApp((s) => s.notify);

  const runCapability = language === 'cpp' ? 'run-cpp' : 'run-python';
  const canRun = isAvailable(runCapability);
  const canShare = isAvailable('share');

  return (
    <header className={styles.bar}>
      <Logo />

      <button
        type="button"
        className={styles.problemField}
        aria-disabled="true"
        onClick={() => notify(`Problem input arrives in ${CAPABILITY_MILESTONE['problem-paste']}.`)}
      >
        <span>Paste a LeetCode link or problem statement</span>
        <span className={styles.soon}>{comingIn('problem-paste')}</span>
      </button>

      <div className={styles.actions}>
        <div className={styles.segmented} role="radiogroup" aria-label="Language">
          {LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              role="radio"
              aria-checked={language === lang}
              tabIndex={language === lang ? 0 : -1}
              className={styles.segment}
              onClick={() => setLanguage(lang)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = lang === 'cpp' ? 'python' : 'cpp';
                  setLanguage(next);
                  (
                    e.currentTarget.parentElement?.querySelector(
                      `[data-lang="${next}"]`,
                    ) as HTMLElement | null
                  )?.focus();
                }
              }}
              data-lang={lang}
            >
              {LANGUAGE_LABEL[lang]}
            </button>
          ))}
        </div>

        <Button
          variant="primary"
          unavailable={!canRun}
          title={canRun ? undefined : comingIn(runCapability)}
          onClick={() => {
            if (!canRun)
              notify(
                `Running ${LANGUAGE_LABEL[language]} arrives in ${CAPABILITY_MILESTONE[runCapability]}.`,
              );
          }}
        >
          Run
          <Kbd keys="Mod+Enter" />
        </Button>

        <Button
          unavailable={!canShare}
          title={canShare ? undefined : comingIn('share')}
          onClick={() => {
            if (!canShare) notify(`Share links arrive in ${CAPABILITY_MILESTONE.share}.`);
          }}
        >
          Share
        </Button>

        <Button
          variant="quiet"
          aria-label="Open command palette"
          onClick={() => setPaletteOpen(true)}
        >
          <Kbd keys="Mod+K" />
        </Button>
      </div>
    </header>
  );
}
