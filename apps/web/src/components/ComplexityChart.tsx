import { formatComplexity } from '@dryrun/core';
import { predict, type ComplexityResult, type ModelFit } from '@dryrun/complexity';
import { formatCount, formatN, formatSeconds } from '../lib/format';
import styles from './ComplexityChart.module.css';

const W = 560;
const H = 260;
const M = { top: 16, right: 16, bottom: 34, left: 56 };

const log = Math.log10;

function ticks(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(log(lo)); e <= Math.ceil(log(hi)); e++) {
    const v = 10 ** e;
    if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
  }
  return out;
}

export function ComplexityChart({ result, maxN }: { result: ComplexityResult; maxN: number }) {
  const { points, fit, mode } = result;
  if (points.length === 0) return null;
  const xs = points.map((p) => p.n);
  const xMin = Math.max(1, Math.min(...xs));
  const xMeasuredMax = Math.max(...xs);
  const showExtrapolation = result.extrapolated && fit !== null && maxN > xMeasuredMax;
  const xMax = showExtrapolation ? maxN : xMeasuredMax;

  const curve = (m: ModelFit, from: number, to: number) => {
    const out: [number, number][] = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const n = 10 ** (log(from) + ((log(to) - log(from)) * i) / steps);
      const y = predict(m, n);
      if (y > 0 && Number.isFinite(y)) out.push([n, y]);
    }
    return out;
  };
  const best = fit ? curve(fit.best, xMin, xMeasuredMax) : [];
  const runner = fit?.runnerUp ? curve(fit.runnerUp, xMin, xMeasuredMax) : [];
  const extra = fit && showExtrapolation ? curve(fit.best, xMeasuredMax, xMax) : [];

  const ys = [
    ...points.map((p) => p.y),
    ...best.map((p) => p[1]),
    ...extra.map((p) => p[1]),
  ].filter((y) => y > 0);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const pad = (a: number, b: number): [number, number] =>
    b / a < 10 ? [a / 2, b * 2] : [a / 1.3, b * 1.3];
  const [yLo, yHi] = pad(yMin, yMax);
  const [xLo, xHi]: [number, number] = xMax / xMin < 4 ? [xMin / 1.5, xMax * 1.5] : [xMin, xMax];

  const sx = (n: number) =>
    M.left + ((log(n) - log(xLo)) / (log(xHi) - log(xLo) || 1)) * (W - M.left - M.right);
  const sy = (y: number) =>
    H - M.bottom - ((log(y) - log(yLo)) / (log(yHi) - log(yLo) || 1)) * (H - M.top - M.bottom);
  const path = (pts: [number, number][]) =>
    pts.map(([n, y], i) => `${i ? 'L' : 'M'}${sx(n).toFixed(1)},${sy(y).toFixed(1)}`).join('');
  const fmtY = (y: number) => (mode === 'time' ? formatSeconds(y) : formatCount(y));
  const fmtX = (n: number) => (n >= 1000 ? formatCount(n) : String(n));

  const label = fit
    ? `Log-log chart of ${mode === 'time' ? 'time per call' : 'operation count'} against n for ${points.length} sizes. Best fit ${formatComplexity(fit.best.cls)}${fit.runnerUp ? `, runner-up ${formatComplexity(fit.runnerUp.cls)}` : ''}.`
    : 'Measurements';

  return (
    <figure className={styles.figure}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={styles.svg}>
        {ticks(xLo, xHi).map((t) => (
          <g key={`x${t}`}>
            <line x1={sx(t)} x2={sx(t)} y1={M.top} y2={H - M.bottom} className={styles.grid} />
            <text x={sx(t)} y={H - M.bottom + 16} className={styles.tick} textAnchor="middle">
              {fmtX(t)}
            </text>
          </g>
        ))}
        {ticks(yLo, yHi).map((t) => (
          <g key={`y${t}`}>
            <line x1={M.left} x2={W - M.right} y1={sy(t)} y2={sy(t)} className={styles.grid} />
            <text x={M.left - 8} y={sy(t) + 4} className={styles.tick} textAnchor="end">
              {fmtY(t)}
            </text>
          </g>
        ))}
        <text x={W - M.right} y={H - 4} className={styles.axis} textAnchor="end">
          n ({result.sizeParam}), log scale
        </text>
        {runner.length > 1 && <path d={path(runner)} className={styles.runner} />}
        {best.length > 1 && <path d={path(best)} className={styles.best} />}
        {extra.length > 1 && <path d={path(extra)} className={styles.extra} />}
        {points.map((p) => (
          <circle key={p.n} cx={sx(p.n)} cy={sy(p.y)} r={3.5} className={styles.point}>
            <title>{`n = ${formatN(p.n)}: ${fmtY(p.y)} (${p.shape})`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className={styles.legend}>
        <span className={styles.keyPoint}>measured</span>
        {fit && <span className={styles.keyBest}>{formatComplexity(fit.best.cls)} fit</span>}
        {fit?.runnerUp && (
          <span className={styles.keyRunner}>{formatComplexity(fit.runnerUp.cls)} (runner-up)</span>
        )}
        {extra.length > 1 && <span className={styles.keyExtra}>extrapolated</span>}
      </figcaption>
      <table className="visually-hidden">
        <caption>Measurements</caption>
        <thead>
          <tr>
            <th>n</th>
            <th>{mode === 'time' ? 'Time per call' : 'Operations'}</th>
            <th>Input shape</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.n}>
              <td>{formatN(p.n)}</td>
              <td>{fmtY(p.y)}</td>
              <td>{p.shape}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
