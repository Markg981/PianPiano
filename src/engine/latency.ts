/**
 * Taratura del ritardo: tra il clic che l'app mette in coda e la nota che le arriva passano il
 * ritardo di altoparlanti o cuffie (con il Bluetooth anche 200–300 ms) e quello dell'ingresso.
 * Chi suona perfettamente a tempo risulterebbe sempre in ritardo: qui si misura di quanto.
 */

/** Da dove arrivano le note: ogni strada ha il suo ritardo. */
export type LatencyPath = 'midi' | 'mic' | 'screen';
export type LatencySettings = Partial<Record<LatencyPath, number>>;

export const LATENCY_CONFIG = {
  bpm: 80,
  /** Clic d'ascolto prima di quelli che contano. */
  leadIn: 4,
  clicks: 12,
  /** Una nota si abbina al clic da cui dista tra questi due valori. */
  earliestMs: -200,
  latestMs: 500,
  minTaps: 8,
  /** Quanto possono oscillare le note attorno al valore centrale perché la misura sia credibile. */
  maxSpreadMs: 45,
  /** Sotto questa soglia non si corregge nulla: è la normale oscillazione di chi suona. */
  ignoreBelowMs: 15,
  minMs: -60,
  maxMs: 400,
} as const;

export type LatencyOutcome =
  | { ok: true; ms: number; spread: number; used: number }
  | { ok: false; reason: 'few' | 'uneven'; used: number };

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** `clicks` e `taps` sullo stesso orologio, in millisecondi. */
export function estimateLatency(clicks: readonly number[], taps: readonly number[], cfg = LATENCY_CONFIG): LatencyOutcome {
  const deltas: number[] = [];
  for (const c of clicks) {
    // Per ogni clic la nota che ci cade dentro; se sono più d'una, quella più vicina.
    const near = taps.map((t) => t - c).filter((d) => d >= cfg.earliestMs && d < cfg.latestMs);
    if (near.length) deltas.push(near.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)));
  }
  if (deltas.length < cfg.minTaps) return { ok: false, reason: 'few', used: deltas.length };
  const mid = median(deltas);
  const spread = median(deltas.map((d) => Math.abs(d - mid)));
  if (spread > cfg.maxSpreadMs) return { ok: false, reason: 'uneven', used: deltas.length };
  const ms = Math.round(Math.max(cfg.minMs, Math.min(cfg.maxMs, mid)));
  return { ok: true, ms: Math.abs(ms) < cfg.ignoreBelowMs ? 0 : ms, spread: Math.round(spread), used: deltas.length };
}

/** Valori salvati, ripuliti: un archivio modificato a mano non deve spostare il giudizio. */
export function normalizeLatency(value: unknown): LatencySettings {
  const out: LatencySettings = {};
  if (typeof value !== 'object' || value === null) return out;
  for (const path of ['midi', 'mic', 'screen'] as const) {
    const v = (value as Record<string, unknown>)[path];
    if (typeof v === 'number' && Number.isFinite(v)) out[path] = Math.max(LATENCY_CONFIG.minMs, Math.min(LATENCY_CONFIG.maxMs, Math.round(v)));
  }
  return out;
}
