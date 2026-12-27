import { fingeringPlan, keyCenter } from './fingering';
import type { Hand, PracticeStep, Score } from './model';
import { isBlackKey } from './pitch';
import { buildSteps } from './timeline';
import { tr } from '../i18n';

/**
 * Difficoltà stimata, da 1 a 10, con i motivi. Guarda solo ciò che è scritto: velocità,
 * accordi, spostamenti, indipendenza delle mani, ritmo, tasti neri, lunghezza.
 * I pesi sono tarati sui brani del pacchetto base, che hanno un livello deciso a mano (1–5).
 */

export interface Difficulty {
  level: number;
  reasons: string[];
  skills: string[];
}

export type Band = 'start' | 'easy' | 'middle' | 'advanced' | 'expert';
export const BANDS: Array<{ id: Band; label: string; from: number; to: number; hint: string }> = [
  { id: 'start', label: tr('Primi passi'), from: 1, to: 2, hint: tr('Poche note vicine, quasi sempre una mano') },
  { id: 'easy', label: tr('Facile'), from: 3, to: 5, hint: tr('Crome, piccoli salti, due mani semplici') },
  { id: 'middle', label: tr('Intermedio'), from: 6, to: 7, hint: tr('Mani indipendenti, accordi, più velocità') },
  { id: 'advanced', label: tr('Avanzato'), from: 8, to: 9, hint: tr('Passaggi veloci, salti ampi, ritmi complessi') },
  { id: 'expert', label: tr('Esperto'), from: 10, to: 10, hint: tr('Tutto insieme e a velocità da concerto') },
];
export function bandOf(level: number): Band {
  return (BANDS.find((b) => level >= b.from && level <= b.to) ?? BANDS[BANDS.length - 1]).id;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** 0 fino a `from`, 1 da `to` in poi. */
const ramp = (x: number, from: number, to: number) => clamp((x - from) / (to - from));

function percentile(list: number[], p: number): number {
  if (list.length === 0) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

const cache = new WeakMap<Score, Difficulty>();

export function difficultyOf(score: Score): Difficulty {
  let d = cache.get(score);
  if (!d) cache.set(score, (d = compute(score)));
  return d;
}

function compute(score: Score): Difficulty {
  const steps = buildSteps(score).filter((s) => !s.isRest);
  if (steps.length === 0) return { level: 1, reasons: [], skills: [] };
  const sec = 60 / score.tempoBpm;
  const plan = fingeringPlan(steps);
  const of = (s: PracticeStep, h: Hand) => s.midis.filter((m) => (s.hands[m] ?? 'R') === h);

  let peak = 0;
  const jumps: number[] = [];
  const sizes: number[] = [];
  const spans: number[] = [];
  let repeated = 0;
  for (const hand of ['R', 'L'] as const) {
    const mine = steps.filter((s) => of(s, hand).length > 0);
    // Velocità sostenuta: attacchi al secondo della mano, su finestre di quattro battiti.
    const rates = mine.map((s, i) => {
      let j = i;
      while (j < mine.length && mine[j].onset < s.onset + 4) j++;
      return (j - i) / (4 * sec);
    });
    peak = Math.max(peak, percentile(rates, 0.85));
    mine.forEach((s, i) => {
      const keys = of(s, hand);
      sizes.push(keys.length);
      spans.push(keys[keys.length - 1] - keys[0]);
      if (i === 0) return;
      const before = of(mine[i - 1], hand);
      if (keys.length === 1 && before.length === 1 && keys[0] === before[0]) repeated++;
      // Spostamento della mano: dove finirebbe il pollice prima e dopo.
      const thumb = (st: PracticeStep, ms: number[]) =>
        ms.reduce((t, m) => t + (hand === 'R' ? 1 : -1) * keyCenter(m) - (plan.get(st.id)?.[m] ?? 3), 0) / ms.length;
      const gap = Math.max(0.15, (s.onset - mine[i - 1].onset) * sec);
      const shift = Math.abs(thumb(s, keys) - thumb(mine[i - 1], before));
      jumps.push(shift < 1.5 ? 0 : shift / Math.sqrt(gap));
    });
  }

  const both = steps.filter((s) => of(s, 'R').length && of(s, 'L').length).length / steps.length;
  const twoHands = steps.some((s) => of(s, 'R').length) && steps.some((s) => of(s, 'L').length);
  // Ritmi diversi nello stesso momento: una mano attacca mentre l'altra tiene.
  const sounding = (h: Hand, t: number) =>
    score.notes.some((n) => !n.rest && !n.tieStop && score.staves.find((st) => st.staff === n.staff)?.hand === h && n.onset < t - 1e-6 && n.onset + n.soundingDuration > t + 1e-6);
  const sample = steps.filter((_, i) => i % Math.ceil(steps.length / 200) === 0);
  const against = twoHands
    ? sample.filter((s) => (of(s, 'R').length && !of(s, 'L').length && sounding('L', s.onset)) || (of(s, 'L').length && !of(s, 'R').length && sounding('R', s.onset))).length / sample.length
    : 0;
  const leftMoves = twoHands ? steps.filter((s) => of(s, 'L').length).length / steps.length : 0;
  const independence = twoHands ? 0.5 + 0.5 * clamp((both * 0.6 + against) * leftMoves * 1.6) : 0;

  const real = score.notes.filter((n) => !n.rest && !n.tieStop);
  const share = (f: (n: (typeof real)[number]) => boolean) => real.filter(f).length / real.length;
  const tuplets = share((n) => !!n.tuplet);
  const sixteenths = share((n) => n.duration <= 0.2501);
  const eighths = share((n) => Math.abs(n.duration - 0.5) < 0.01);
  const offbeat = share((n) => Math.abs(n.onset * 2 - Math.round(n.onset * 2)) < 1e-3 && Math.abs(n.onset - Math.round(n.onset)) > 0.4 && n.duration >= 0.99);
  const ties = share((n) => n.tieStart);
  const dotted = share((n) => [1.5, 0.75, 3].some((d) => Math.abs(n.duration - d) < 0.01));
  const rhythm = clamp(eighths * 0.35 + sixteenths * 1.1 + tuplets * 1.5 + offbeat * 1.5 + ties * 0.8 + dotted * 0.5);
  const black = share((n) => n.midi !== undefined && isBlackKey(n.midi));
  const chordSize = sizes.reduce((s, x) => s + x, 0) / sizes.length;
  const wide = percentile(spans, 0.9);
  const jump = jumps.length ? jumps.reduce((s, x) => s + Math.min(12, x), 0) / jumps.length : 0;

  const parts = [
    { points: 3.2 * ramp(peak, 1.2, 7), text: tr('note veloci') },
    { points: 2.2 * independence, text: tr('due mani insieme') },
    { points: 1.6 * ramp(chordSize, 1, 2.8), text: tr('accordi') },
    { points: 0.8 * ramp(wide, 7, 14), text: tr('mano molto aperta') },
    { points: 1.8 * ramp(jump, 0.2, 3), text: tr('salti e spostamenti') },
    { points: 1.6 * rhythm, text: tr('ritmi complessi') },
    { points: 1.1 * ramp(black, 0.05, 0.45), text: tr('molti tasti neri') },
    { points: 0.8 * ramp(score.measures.length, 8, 80), text: tr('brano lungo') },
  ];
  const level = clamp(Math.round(1 + parts.reduce((s, p) => s + p.points, 0)), 1, 10);
  const reasons = parts
    .filter((p) => p.points >= 0.4)
    .sort((a, b) => b.points - a.points)
    .slice(0, 3)
    .map((p) => p.text);

  const skills: string[] = [];
  if (twoHands) skills.push('due-mani');
  else if (steps.every((s) => of(s, 'L').length)) skills.push('mano-sinistra');
  if (chordSize > 1.15) skills.push('accordi');
  if (eighths + sixteenths > 0.1) skills.push('crome');
  if (dotted > 0.05) skills.push('punto');
  if (ties > 0.03) skills.push('legature');
  if (jump > 0.5) skills.push('salti');
  if (jumps.length && repeated / jumps.length > 0.15) skills.push('ribattuti');
  return { level, reasons, skills };
}
