import { useEffect, useState } from 'react';
import { formatBytes } from '../lib/format';
import { useSession } from '../state/session';
import styles from './RuntimeStatus.module.css';

/** Shows real download progress (bytes of a known total) and an ETA while Python loads. */
export function RuntimeStatus() {
  const runtime = useSession((s) => s.runtime);
  const [eta, setEta] = useState<number | null>(null);
  const p = runtime.progress;

  // Download rate over the last 3 s, from progress events as they arrive.
  useEffect(() => {
    let samples: { t: number; bytes: number }[] = [];
    return useSession.subscribe((state) => {
      const progress = state.runtime.progress;
      if (state.runtime.status !== 'loading' || !progress) {
        samples = [];
        setEta(null);
        return;
      }
      const now = performance.now();
      samples = [
        ...samples.filter((x) => now - x.t < 3000),
        { t: now, bytes: progress.downloadedBytes ?? 0 },
      ];
      const first = samples[0];
      const rate =
        first && now > first.t
          ? ((progress.downloadedBytes ?? 0) - first.bytes) / ((now - first.t) / 1000)
          : 0;
      setEta(
        rate > 0 && progress.totalBytes
          ? (progress.totalBytes - progress.loadedBytes) / rate
          : null,
      );
    });
  }, []);

  if (runtime.status === 'error') {
    return (
      <div className={styles.bar} role="alert">
        Python couldn’t start: {runtime.error}. Reload the page to try again.
      </div>
    );
  }
  if (runtime.status !== 'loading' || !p) return null;
  const fraction = p.totalBytes ? Math.min(1, p.loadedBytes / p.totalBytes) : 0;
  const fromCache = (p.downloadedBytes ?? 0) === 0 && p.loadedBytes > 0;
  return (
    <div className={styles.bar} role="status" aria-live="polite">
      <span>
        {p.stage}
        {p.totalBytes && p.stage.startsWith('Downloading') && !fromCache
          ? `: ${formatBytes(p.loadedBytes)} of ${formatBytes(p.totalBytes)}${eta !== null && eta > 1 ? `, about ${Math.ceil(eta)} s left` : ''}`
          : ''}
        {fromCache && p.stage.startsWith('Downloading')
          ? ': loading from this browser’s cache'
          : ''}
      </span>
      <span className={styles.track} aria-hidden="true">
        <span className={styles.fill} style={{ transform: `scaleX(${fraction})` }} />
      </span>
    </div>
  );
}
