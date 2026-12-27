import { snap, type Hand, type KeyInfo, type Measure, type ScoreNote } from '../model';
import { spellMidi } from '../pitch';

/**
 * Da eventi MIDI a notazione leggibile: griglia ritmica battito per battito, una voce per
 * mano, pause, legature di valore alle stanghette. È una trascrizione ragionata, non
 * l'originale: abbellimenti, più voci nella stessa mano e rubato vengono semplificati.
 */

export interface RawNote {
  id: string;
  onset: number;
  end: number;
  midi: number;
  hand: Hand;
}

type TimeSig = { beats: number; beatType: number };

const E = 1e-6;
/** Parti in cui dividere un battito, con la penalità che fa preferire le figure più semplici. */
const DIVS: Array<{ div: number; penalty: number }> = [
  { div: 1, penalty: 0 },
  { div: 2, penalty: 0.004 },
  { div: 4, penalty: 0.012 },
  { div: 3, penalty: 0.02 },
  { div: 6, penalty: 0.045 },
  { div: 8, penalty: 0.045 },
];
/** Attacchi più vicini di così (in battiti) sono la stessa nota o accordo suonato non perfettamente insieme. */
const SAME_ATTACK = 0.045;

/** Per ogni battito sceglie la divisione che descrive meglio gli attacchi di entrambe le mani. */
function chooseGrid(notes: RawNote[], allowTernary: boolean): { divs: Map<number, number>; error: number } {
  const byBeat = new Map<number, number[]>();
  for (const n of notes) {
    const b = Math.floor(n.onset + 0.06);
    const list = byBeat.get(b);
    if (list) list.push(n.onset - b);
    else byBeat.set(b, [n.onset - b]);
  }
  const divs = new Map<number, number>();
  let error = 0;
  for (const [beat, offsets] of byBeat) {
    offsets.sort((a, b) => a - b);
    let best = { cost: Infinity, div: 4 };
    for (const { div, penalty } of DIVS) {
      if (!allowTernary && div % 3 === 0) continue;
      let err = 0;
      let collisions = 0;
      offsets.forEach((o, i) => {
        err += Math.abs(o - Math.round(o * div) / div);
        const prev = offsets[i - 1];
        if (prev !== undefined && o - prev > SAME_ATTACK && Math.round(o * div) === Math.round(prev * div)) collisions++;
      });
      err /= offsets.length;
      const cost = err + penalty + collisions * 0.25;
      if (cost < best.cost - E) best = { cost, div };
    }
    divs.set(beat, best.div);
    // Conta anche la complessità: un ritmo libero si lascia descrivere solo da figure molto fitte.
    error += best.cost * offsets.length;
  }
  return { divs, error: notes.length ? error / notes.length : 0 };
}

/** Lunghezze scrivibili con una sola figura, dalla più lunga. */
const BINARY = [1, 0.75, 0.5, 0.375, 0.25, 0.125];
const TERNARY = [2 / 3, 1 / 3, 1 / 6];

/** Divide un intervallo in figure scrivibili, senza attraversare stanghette né nascondere i battiti. */
export function splitSpan(
  start: number,
  end: number,
  measureStart: number,
  measureLength: number,
  unit: number,
  ternary: (beat: number) => boolean,
): Array<{ start: number; duration: number; triplet: boolean }> {
  const out: Array<{ start: number; duration: number; triplet: boolean }> = [];
  const limit = Math.min(end, measureStart + measureLength);
  let t = start;
  for (let guard = 0; guard < 256 && t < limit - E; guard++) {
    const rel = t - measureStart;
    const inUnit = rel / unit - Math.floor(rel / unit + E);
    const left = limit - t;
    const isTernary = unit === 1 && ternary(Math.floor(t + E));
    let d = 0;
    let triplet = false;
    if (inUnit < E && left > unit - E) {
      const candidates = unit === 1 ? [4, 3, 2, 1.5, 1] : [unit * 2, unit];
      d = candidates.find((c) => c <= left + E && (c !== 1.5 || (Math.abs(left - 1.5) < E && !ternary(Math.floor(t + 1 + E))))) ?? unit;
    } else if (unit === 1 && !isTernary && Math.abs(inUnit - 0.5) < E && Math.abs(left - 1) < E && !ternary(Math.floor(t + 0.5 + E))) {
      d = 1; // sincope semplice: si legge meglio come una sola figura
    } else {
      const unitLeft = Math.min(left, (1 - (inUnit < E ? 0 : inUnit)) * unit);
      const sizes = isTernary ? TERNARY : BINARY;
      d = sizes.find((c) => c <= unitLeft + E) ?? unitLeft;
      triplet = isTernary && Math.abs(d * 8 - Math.round(d * 8)) > 1e-4;
    }
    d = snap(d);
    if (d < E) break;
    out.push({ start: snap(t), duration: d, triplet });
    t = snap(t + d);
  }
  return out;
}

export function notate(
  raw: RawNote[],
  measures: Measure[],
  timeSig: TimeSig,
  staffOf: (hand: Hand) => number,
  preferFlats: boolean,
): { notes: ScoreNote[]; error: number } {
  // Nei tempi composti (6/8, 9/8…) la suddivisione in tre è già nel metro.
  const compound = timeSig.beatType === 8 && timeSig.beats % 3 === 0;
  const { divs, error } = chooseGrid(raw, !compound);
  const divAt = (beat: number) => divs.get(beat) ?? 4;
  const ternary = (beat: number) => divAt(beat) % 3 === 0;
  const total = measures.length ? measures[measures.length - 1].start + measures[measures.length - 1].length : 0;
  const round = (t: number, attack: boolean) => {
    const beat = Math.floor(t + (attack ? 0.06 : E));
    // Per le fini basta il sedicesimo (o la terzina), anche dove gli attacchi stanno sul battito.
    const div = attack ? divAt(beat) : ternary(beat) ? 3 : Math.max(4, divAt(beat));
    return snap(beat + Math.round((t - beat) * div) / div);
  };
  const unit = compound ? 1.5 : 1;
  const measureLength = measures[0]?.length ?? 4;
  const measureAt = (t: number) => measures[Math.min(measures.length - 1, Math.max(0, Math.floor(t / measureLength + E)))];
  const notes: ScoreNote[] = [];

  for (const hand of ['R', 'L'] as const) {
    const groups = new Map<number, RawNote[]>();
    for (const n of raw) {
      if (n.hand !== hand) continue;
      const onset = Math.min(round(n.onset, true), snap(total - 0.125));
      const g = groups.get(onset);
      if (!g) groups.set(onset, [n]);
      else if (!g.some((x) => x.midi === n.midi)) g.push(n);
    }
    if (groups.size === 0) continue;
    const staff = staffOf(hand);
    const onsets = [...groups.keys()].sort((a, b) => a - b);

    const emitRest = (from: number, to: number) => {
      let t = from;
      while (t < to - E) {
        const m = measureAt(t);
        for (const p of splitSpan(t, to, m.start, m.length, unit, ternary)) {
          const whole = Math.abs(p.start - m.start) < E && Math.abs(to - t) > m.length - E;
          if (whole) {
            notes.push(rest(`r${staff}-${m.index}`, m, staff, m.start, m.length, false));
            break;
          }
          notes.push(rest(`r${staff}-${Math.round(p.start * 1000)}`, m, staff, p.start, p.duration, p.triplet));
        }
        t = snap(m.start + m.length);
      }
    };

    let cursor = 0;
    onsets.forEach((onset, i) => {
      const group = groups.get(onset)!.sort((a, b) => a.midi - b.midi);
      const next = onsets[i + 1] ?? total;
      const gap = next - onset;
      const longest = Math.max(...group.map((n) => n.end - n.onset));
      let end = Math.max(round(onset + longest, false), snap(onset + (ternary(Math.floor(onset + E)) ? 1 / 6 : 0.125)));
      // Note quasi legate: la piccola aria prima della successiva non è una pausa.
      if (gap <= 1 + E ? longest >= gap * 0.5 : next - (onset + longest) < 0.26) end = next;
      end = Math.min(end, next, total);
      if (onset > cursor + E) emitRest(cursor, onset);
      const pieces: Array<{ start: number; duration: number; triplet: boolean; m: Measure }> = [];
      for (let t = onset; t < end - E; ) {
        const m = measureAt(t);
        for (const p of splitSpan(t, end, m.start, m.length, unit, ternary)) pieces.push({ ...p, m });
        t = snap(m.start + m.length);
      }
      for (const n of group) {
        pieces.forEach((p, k) =>
          notes.push({
            id: k === 0 ? n.id : `${n.id}-t${k}`,
            partIndex: 0,
            measureIndex: p.m.index,
            staff,
            voice: 1,
            onset: p.start,
            duration: p.duration,
            rest: false,
            midi: n.midi,
            pitch: spellMidi(n.midi, preferFlats),
            tieStop: k > 0,
            tieStart: k < pieces.length - 1,
            soundingDuration: k === 0 ? snap(end - onset) : p.duration,
            dots: 0,
            ...(p.triplet ? { tuplet: { actual: 3, normal: 2 } } : {}),
          }),
        );
      }
      cursor = end;
    });
    if (cursor < total - E) emitRest(cursor, total);
  }
  notes.sort((a, b) => a.onset - b.onset || a.staff - b.staff || (a.midi ?? 0) - (b.midi ?? 0));
  return { notes, error };
}

function rest(id: string, m: Measure, staff: number, onset: number, duration: number, triplet: boolean): ScoreNote {
  return {
    id,
    partIndex: 0,
    measureIndex: m.index,
    staff,
    voice: 1,
    onset,
    duration,
    rest: true,
    tieStop: false,
    tieStart: false,
    soundingDuration: duration,
    dots: 0,
    ...(triplet ? { tuplet: { actual: 3, normal: 2 } } : {}),
  };
}

/**
 * Divide tra le due mani una traccia unica. Segue la posizione di ciascuna mano e non le
 * chiede di aprirsi oltre l'ottava, se si può evitare. È una proposta.
 */
export function splitHands(notes: Array<Omit<RawNote, 'hand'>>): RawNote[] {
  const sorted = [...notes].sort((a, b) => a.onset - b.onset || a.midi - b.midi);
  const out: RawNote[] = [];
  let left = 48;
  let right = 69;
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j].onset - sorted[i].onset <= SAME_ATTACK) j++;
    const chord = sorted.slice(i, j).sort((a, b) => a.midi - b.midi);
    let best = { cost: Infinity, cut: 0 };
    for (let cut = 0; cut <= chord.length; cut++) {
      const l = chord.slice(0, cut).map((n) => n.midi);
      const r = chord.slice(cut).map((n) => n.midi);
      const cost = side(l, left, (m) => Math.max(0, m - 62)) + side(r, right, (m) => Math.max(0, 57 - m));
      if (cost < best.cost) best = { cost, cut };
    }
    chord.forEach((n, k) => out.push({ ...n, hand: k < best.cut ? 'L' : 'R' }));
    const l = chord.slice(0, best.cut);
    const r = chord.slice(best.cut);
    if (l.length) left = left * 0.6 + mean(l) * 0.4;
    if (r.length) right = right * 0.6 + mean(r) * 0.4;
    i = j;
  }
  return out;
}

function mean(list: Array<{ midi: number }>): number {
  return list.reduce((s, n) => s + n.midi, 0) / list.length;
}

function side(midis: number[], center: number, wrongSide: (m: number) => number): number {
  if (midis.length === 0) return 0;
  const span = midis[midis.length - 1] - midis[0];
  return (
    midis.reduce((s, m) => s + Math.abs(m - center) + wrongSide(m) * 2, 0) + Math.max(0, span - 12) * 8 + Math.max(0, midis.length - 5) * 50
  );
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FIFTHS_OF_MAJOR = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** Tonalità più probabile dalle note (profili di Krumhansl): serve ad armatura e grafia, resta una stima. */
export function estimateKey(notes: Array<{ midi: number; onset: number; end: number }>): KeyInfo {
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[n.midi % 12] += Math.min(4, Math.max(0.1, n.end - n.onset));
  const total = weight.reduce((s, w) => s + w, 0) || 1;
  let best = { r: -Infinity, tonic: 0, mode: 'major' as KeyInfo['mode'] };
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const [mode, profile] of [['major', MAJOR], ['minor', MINOR]] as const) {
      const scale = mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
      const outside = weight.reduce((s, w, i) => s + (scale.includes((i - tonic + 12) % 12) ? 0 : w), 0) / total;
      // Le note estranee pesano molto: ognuna sarebbe un'alterazione in più da leggere.
      const r = correlation(weight, profile.map((_, i) => profile[(i - tonic + 12) % 12])) - outside * 8;
      if (r > best.r) best = { r, tonic, mode };
    }
  }
  const major = best.mode === 'major' ? best.tonic : (best.tonic + 3) % 12;
  return { fifths: FIFTHS_OF_MAJOR[major], mode: best.mode, reliable: false };
}

function correlation(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  a.forEach((x, i) => {
    num += (x - ma) * (b[i] - mb);
    da += (x - ma) ** 2;
    db += (b[i] - mb) ** 2;
  });
  return da > 0 ? num / Math.sqrt(da * db) : 0;
}
