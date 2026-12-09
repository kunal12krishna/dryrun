import { SAMPLES, type Sample } from '../samples';
import { useApp } from '../state/store';
import { useSession } from '../state/session';

export function loadSample(sample: Sample): void {
  const app = useApp.getState();
  const language = sample.code[app.language] !== undefined ? app.language : 'python';
  app.setLanguage(language);
  app.loadCode(language, sample.code[language] ?? '');
  useSession.getState().setProblemText(sample.problem);
  useSession.getState().setEntryOverride(null);
  app.notify(`Loaded “${sample.title.split(' (')[0] ?? sample.title}”.`);
}

export { SAMPLES };
