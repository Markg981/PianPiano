import { pick, rng } from './random';

/** Giochi di ritmo: si ascolta un ritmo e lo si ripete su un tasto qualsiasi. */
const CELLS = [[1, 1], [2], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5], [0.5, 0.5, 0.5, 0.5]];

/** Durate in battiti: due cellule al primo livello, poi sempre più varie. */
export function rhythmPattern(level: number, seed: number): number[] {
  const r = rng(seed);
  const l = Math.max(1, Math.min(4, level));
  const cells = CELLS.slice(0, l + 2);
  const out = [...pick(r, cells), ...pick(r, cells)];
  return out.length < 3 ? [1, 1, 2] : out;
}

/** Confronta gli intervalli tra i colpi, a prescindere dalla velocità scelta. */
export function rhythmMatches(pattern: number[], tapsMs: number[]): boolean {
  if (tapsMs.length !== pattern.length) return false;
  // L'ultima durata non ha un colpo che la chiude.
  const want = pattern.slice(0, -1);
  const got = tapsMs.slice(1).map((t, i) => t - tapsMs[i]);
  const unit = got.reduce((a, b) => a + b, 0) / want.reduce((a, b) => a + b, 0);
  return want.every((w, i) => Math.abs(got[i] / unit - w) <= Math.max(0.3, w * 0.3));
}
