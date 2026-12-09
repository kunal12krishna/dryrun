import { useRef } from 'react';
import { MAX_LEFT_FRACTION, MIN_LEFT_FRACTION, useApp } from '../state/store';
import styles from './Splitter.module.css';

/** Vertical resize handle between the two columns. Drag, or focus it and use ← →. */
export function Splitter() {
  const leftFraction = useApp((s) => s.leftFraction);
  const setLeftFraction = useApp((s) => s.setLeftFraction);
  const dragging = useRef(false);

  const fromPointer = (clientX: number, el: HTMLElement) => {
    const container = el.parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setLeftFraction((clientX - rect.left) / rect.width);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panels"
      aria-valuemin={Math.round(MIN_LEFT_FRACTION * 100)}
      aria-valuemax={Math.round(MAX_LEFT_FRACTION * 100)}
      aria-valuenow={Math.round(leftFraction * 100)}
      tabIndex={0}
      className={styles.splitter}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (dragging.current) fromPointer(e.clientX, e.currentTarget);
      }}
      onPointerUp={(e) => {
        dragging.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onDoubleClick={() => setLeftFraction(0.5)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.1 : 0.02;
        if (e.key === 'ArrowLeft') setLeftFraction(leftFraction - step);
        else if (e.key === 'ArrowRight') setLeftFraction(leftFraction + step);
        else if (e.key === 'Home') setLeftFraction(MIN_LEFT_FRACTION);
        else if (e.key === 'End') setLeftFraction(MAX_LEFT_FRACTION);
        else return;
        e.preventDefault();
      }}
    />
  );
}
