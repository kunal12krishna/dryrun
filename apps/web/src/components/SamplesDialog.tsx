import { loadSample, SAMPLES } from '../services/samples';
import { useApp } from '../state/store';
import { Dialog } from './Dialog';
import styles from './SamplesDialog.module.css';

export function SamplesDialog() {
  const open = useApp((s) => s.samplesOpen);
  const setOpen = useApp((s) => s.setSamplesOpen);
  if (!open) return null;
  return (
    <Dialog label="Samples" onClose={() => setOpen(false)} width={560}>
      <div className={styles.body}>
        <h2 className={styles.title}>Try a sample</h2>
        <p className={styles.hint}>
          Each one loads a problem and a Python solution. C++ versions arrive in M2.
        </p>
        <ul className={styles.list}>
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  setOpen(false);
                  loadSample(s);
                }}
              >
                <span className={styles.name}>{s.title}</span>
                <span className={styles.shows}>{s.shows}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
