import type { Hand, PracticeStep } from './model';
import { EPS } from './model';
import { isBlackKey } from './pitch';

/**
 * Diteggiatura proposta: per ogni mano cerca, su tutto il brano, la sequenza di dita con il
 * minor numero di salti, incroci scomodi e aperture. Le dita scritte nel file prevalgono.
 * È un suggerimento meccanico: un insegnante può preferire altro.
 */

/** Posizione orizzontale del centro di un tasto, in larghezze di tasto bianco (Do-1 = 0,5). */
export function keyCenter(midi: number): number {
  const pc = midi % 12;
  const whites = Math.floor(midi / 12) * 7 + [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][pc];
  return isBlackKey(midi) ? whites : whites + 0.5;
}

const COMBOS: number[][][] = [[], [], [], [], [], []];
for (let mask = 1; mask < 32; mask++) {
  const fingers = [1, 2, 3, 4, 5].filter((f) => mask & (1 << (f - 1)));
  COMBOS[fingers.length].push(fingers);
}

interface Group {
  step: PracticeStep;
  /** Tasti nell'ordine dal pollice al mignolo. */
  midis: number[];
  /** Posizioni crescenti dal pollice al mignolo (specchiate per la sinistra). */
  xs: number[];
  options: number[][];
}

function localCost(g: Group, fingers: number[]): number {
  let cost = 0;
  fingers.forEach((f, i) => {
    const black = isBlackKey(g.midis[i]);
    if (f === 1 && black) cost += 1.6;
    if (f === 5) cost += black ? 1 : 0.25;
    if (f === 4) cost += 0.35;
    if (i > 0) {
      const gap = g.xs[i] - g.xs[i - 1];
      const df = f - fingers[i - 1];
      cost += gap > df ? (gap - df) * (fingers[i - 1] === 1 ? 0.35 : 1.2) : (df - gap) * 0.8;
    }
  });
  return cost;
}

function moveCost(a: Group, fa: number[], b: Group, fb: number[]): number {
  if (fa.length === 1 && fb.length === 1) {
    const d = b.xs[0] - a.xs[0];
    const df = fb[0] - fa[0];
    if (Math.abs(d) < EPS) return df === 0 ? 0 : 1.5;
    if (df === 0) return 3 + Math.min(4, Math.abs(d) * 0.4);
    if (Math.sign(d) === Math.sign(df)) {
      const stretch = Math.abs(d) - Math.abs(df);
      const easy = fa[0] === 1 || fb[0] === 1 ? 0.5 : 1.3;
      return Math.min(6, stretch > 0 ? stretch * easy : -stretch * 0.9);
    }
    // Passaggio del pollice sotto, o delle dita sopra il pollice.
    const crossing = (d > 0 && fb[0] === 1) || (d < 0 && fa[0] === 1);
    const other = d > 0 ? fa[0] : fb[0];
    if (crossing && other !== 5 && Math.abs(d) <= 2.01) return 1.8 + (Math.abs(d) - 1) * 0.6;
    return 7 + Math.min(4, Math.abs(d) * 0.4);
  }
  const anchor = (g: Group, f: number[]) => g.xs.reduce((s, x, i) => s + x - f[i], 0) / f.length;
  return Math.min(7, Math.abs(anchor(b, fb) - anchor(a, fa)));
}

function solve(steps: PracticeStep[], hand: Hand): Map<string, Record<number, number>> {
  const groups: Group[] = [];
  for (const step of steps) {
    if (step.isRest) continue;
    let midis = step.midis.filter((m) => (step.hands[m] ?? 'R') === hand).slice(0, 5);
    if (midis.length === 0) continue;
    if (hand === 'L') midis = midis.reverse();
    const all = COMBOS[midis.length];
    const fixed = all.filter((c) => c.every((f, i) => step.fingerings[midis[i]] === undefined || step.fingerings[midis[i]] === f));
    groups.push({
      step,
      midis,
      xs: midis.map((m) => (hand === 'L' ? -keyCenter(m) : keyCenter(m))),
      options: fixed.length ? fixed : all,
    });
  }
  const back: number[][] = [];
  let costs: number[] = [];
  groups.forEach((g, i) => {
    const prev = groups[i - 1];
    const from: number[] = [];
    costs = g.options.map((fingers, k) => {
      const own = localCost(g, fingers);
      if (!prev) return own;
      // Dopo una pausa lunga la mano ha tempo di spostarsi.
      const ease = g.step.onset - prev.step.onset >= 3 ? 0.5 : 1;
      let best = Infinity;
      prev.options.forEach((pf, p) => {
        const c = costs[p] + moveCost(prev, pf, g, fingers) * ease;
        if (c < best) {
          best = c;
          from[k] = p;
        }
      });
      return best + own;
    });
    back.push(from);
  });
  const result = new Map<string, Record<number, number>>();
  let k = costs.indexOf(Math.min(...costs));
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    result.set(g.step.id, Object.fromEntries(g.midis.map((m, j) => [m, g.options[k][j]])));
    k = back[i][k];
  }
  return result;
}

/** Dita per ogni passo: quelle scritte, completate con quelle proposte. */
export function fingeringPlan(steps: PracticeStep[]): Map<string, Record<number, number>> {
  const plan = new Map<string, Record<number, number>>();
  for (const hand of ['R', 'L'] as const) {
    for (const [id, fingers] of solve(steps, hand)) plan.set(id, { ...plan.get(id), ...fingers });
  }
  for (const s of steps) if (!s.isRest) plan.set(s.id, { ...plan.get(s.id), ...s.fingerings });
  return plan;
}

export interface FingerPose {
  finger: number;
  /** Centro del polpastrello, in larghezze di tasto bianco. */
  x: number;
  /** Tasto da premere, se questo dito suona adesso. */
  midi?: number;
}
export interface HandPose {
  hand: Hand;
  /** false: la mano è in attesa sulla posizione della sua prossima nota. */
  playing: boolean;
  fingers: FingerPose[];
}

/** Dove stanno le due mani al passo indicato: chi non suona si prepara sulla prossima posizione. */
export function handPoses(
  steps: PracticeStep[],
  index: number,
  plan: Map<string, Record<number, number>>,
): HandPose[] {
  const poses: HandPose[] = [];
  for (const hand of ['L', 'R'] as const) {
    const uses = (s: PracticeStep) => !s.isRest && s.midis.some((m) => s.hands[m] === hand);
    let at = steps.findIndex((s, i) => i >= index && uses(s));
    if (at < 0) for (let i = Math.min(index, steps.length - 1); i >= 0 && at < 0; i--) if (uses(steps[i])) at = i;
    if (at < 0) continue;
    const step = steps[at];
    const fingers = plan.get(step.id) ?? {};
    const known = step.midis
      .filter((m) => step.hands[m] === hand && fingers[m] !== undefined)
      .map((m) => ({ finger: fingers[m], x: keyCenter(m), midi: m }))
      .sort((a, b) => a.finger - b.finger);
    if (known.length === 0) continue;
    const dir = hand === 'R' ? 1 : -1;
    const playing = at === index;
    poses.push({
      hand,
      playing,
      fingers: [1, 2, 3, 4, 5].map((finger) => {
        const exact = known.find((k) => k.finger === finger);
        if (exact) return playing ? exact : { finger, x: exact.x };
        const before = [...known].reverse().find((k) => k.finger < finger);
        const after = known.find((k) => k.finger > finger);
        let x: number;
        if (before && after) x = before.x + ((after.x - before.x) * (finger - before.finger)) / (after.finger - before.finger);
        else if (before) x = before.x + dir * (finger - before.finger);
        else x = after!.x - dir * (after!.finger - finger);
        return { finger, x };
      }),
    });
  }
  return poses;
}
