import { useEffect } from 'react';
import { useApp } from '../state/store';
import styles from './Toaster.module.css';

const VISIBLE_MS = 3200;

/** Short status messages. The region is always mounted so screen readers announce changes. */
export function Toaster() {
  const toast = useApp((s) => s.toast);
  const dismiss = useApp((s) => s.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <div className={styles.region} role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className={styles.toast}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
