import { buildScore } from '../content/dsl';
import type { Score } from '../music/model';
import { handOfStaff } from '../music/timeline';
import { spellMidi } from '../music/pitch';
import { tr } from '../i18n';

/** Accordi di un brano, base musicale e giri per accompagnare. */
export interface Chord {
  root: number;
  minor: boolean;
}

/** Accordo più plausibile per ogni battuta, dalle note scritte. null se la battuta è vuota. */
export function measureChords(score: Score): Array<Chord | null> {
  let previous: Chord | null = null;
  return score.measures.map((m) => {
    const weight = new Array<number>(12).fill(0);
    let bass: { midi: number; onset: number } | null = null;
    for (const n of score.notes) {
      if (n.rest || n.midi === undefined || n.tieStop) continue;
      const from = Math.max(n.onset, m.start);
      const to = Math.min(n.onset + n.soundingDuration, m.start + m.length);
      if (to <= from) continue;
      const left = handOfStaff(score, n.staff) === 'L';
      // Pesano di più le note lunghe, quelle sul battere e la mano sinistra.
      weight[n.midi % 12] += (to - from) * (left ? 1.6 : 1) + (Math.abs(n.onset - m.start) < 0.01 ? 0.6 : 0);
      if (left && (!bass || n.midi < bass.midi)) bass = { midi: n.midi, onset: n.onset };
    }
    const total = weight.reduce((s, x) => s + x, 0);
    if (total === 0) return previous;
    let best = { value: -Infinity, chord: { root: 0, minor: false } };
    for (let root = 0; root < 12; root++) {
      for (const minor of [false, true]) {
        const tones = [root, (root + (minor ? 3 : 4)) % 12, (root + 7) % 12];
        const inside = tones.reduce((s, t) => s + weight[t], 0);
        let value = inside / total + weight[root] / total / 3;
        if (bass && bass.midi % 12 === root) value += 0.25;
        // Nella tonalità del brano gli accordi più comuni sono quelli sui gradi della scala.
        const tonic = (((score.key.fifths * 7) % 12) + 12) % 12;
        const degree = (root - tonic + 12) % 12;
        if (minor ? [2, 4, 9].includes(degree) : [0, 5, 7].includes(degree)) value += 0.22;
        if (previous && previous.root === root && previous.minor === minor) value += 0.05;
        if (value > best.value) best = { value, chord: { root, minor } };
      }
    }
    previous = best.chord;
    return best.chord;
  });
}

export type BackingSound = 'kick' | 'snare' | 'hat' | 'bass' | 'pad';
export interface BackingEvent {
  beat: number;
  sound: BackingSound;
  midis?: number[];
  /** Durata in battiti, per basso e accordi. */
  length?: number;
}

/** Batteria, basso e accordi tenuti per una battuta. */
export function backingFor(score: Score, chords: Array<Chord | null>, measureIndex: number): BackingEvent[] {
  const m = score.measures[measureIndex];
  if (!m) return [];
  const out: BackingEvent[] = [];
  const compound = m.timeSig.beatType === 8 && m.timeSig.beats % 3 === 0;
  const unit = compound ? 1.5 : 1;
  const beats = Math.floor(m.length / unit + 1e-6);
  for (let k = 0; k < beats; k++) {
    const beat = m.start + k * unit;
    const three = beats === 3;
    if (k === 0 || (!three && beats >= 4 && k === 2)) out.push({ beat, sound: 'kick' });
    else if (three ? k === 2 : k % 2 === 1) out.push({ beat, sound: 'snare' });
    out.push({ beat, sound: 'hat' }, { beat: beat + unit / 2, sound: 'hat' });
  }
  const c = chords[measureIndex];
  if (c) {
    const low = 36 + c.root > 43 ? 24 + c.root : 36 + c.root;
    const half = beats >= 4 ? 2 * unit : m.length;
    out.push({ beat: m.start, sound: 'bass', midis: [low], length: half * 0.95 });
    if (beats >= 4) out.push({ beat: m.start + half, sound: 'bass', midis: [low + 7], length: half * 0.95 });
    out.push({ beat: m.start, sound: 'pad', midis: [0, c.minor ? 3 : 4, 7].map((x) => 48 + ((c.root + x) % 12)), length: m.length * 0.98 });
  }
  return out.sort((a, b) => a.beat - b.beat);
}

export type Pattern = 'held' | 'quarters' | 'bass-chord' | 'broken';
export const PATTERNS: Array<{ id: Pattern; label: string; text: string }> = [
  { id: 'held', label: tr('Accordi tenuti'), text: tr('Un accordo per battuta: guarda la sigla e cambia in tempo.') },
  { id: 'quarters', label: tr('Quattro colpi'), text: tr('L’accordo su ogni battito, come in tante canzoni pop.') },
  { id: 'bass-chord', label: tr('Basso e accordo'), text: tr('La sinistra suona il basso, la destra risponde.') },
  { id: 'broken', label: tr('Accordi spezzati'), text: tr('Le note dell’accordo una alla volta, per le ballate.') },
];

/** Gradi della scala maggiore: I ii iii IV V vi. */
export const PROGRESSIONS: Array<{ id: string; label: string; degrees: number[] }> = [
  { id: 'two', label: tr('Due accordi: I – V'), degrees: [1, 5, 1, 5] },
  { id: 'three', label: tr('Tre accordi: I – IV – V – I'), degrees: [1, 4, 5, 1] },
  { id: 'pop', label: tr('Pop: I – V – vi – IV'), degrees: [1, 5, 6, 4] },
  { id: 'fifties', label: tr('Anni Cinquanta: I – vi – IV – V'), degrees: [1, 6, 4, 5] },
  { id: 'soft', label: tr('Ballata: vi – IV – I – V'), degrees: [6, 4, 1, 5] },
];

const DEGREES: Record<number, Chord> = {
  1: { root: 0, minor: false }, 2: { root: 2, minor: true }, 3: { root: 4, minor: true },
  4: { root: 5, minor: false }, 5: { root: 7, minor: false }, 6: { root: 9, minor: true },
};

export function progressionChords(degrees: number[], fifths: number): Chord[] {
  const tonic = (((fifths * 7) % 12) + 12) % 12;
  return degrees.map((d) => ({ root: (DEGREES[d].root + tonic) % 12, minor: DEGREES[d].minor }));
}

/** Posizione dell'accordo più vicina alla precedente: la mano si sposta il meno possibile. */
export function voicing(c: Chord, near: number): number[] {
  const tones = [0, c.minor ? 3 : 4, 7].map((x) => (c.root + x) % 12);
  let best: number[] = [];
  let cost = Infinity;
  for (let inv = 0; inv < 3; inv++) {
    for (const base of [48, 60]) {
      const notes = [0, 1, 2].map((k) => base + tones[(inv + k) % 3]);
      for (let k = 1; k < 3; k++) while (notes[k] <= notes[k - 1]) notes[k] += 12;
      if (notes[0] < 55 || notes[2] > 79) continue;
      const d = Math.abs((notes[0] + notes[1] + notes[2]) / 3 - near);
      if (d < cost) {
        cost = d;
        best = notes;
      }
    }
  }
  return best;
}

const DURATIONS: Array<[number, string]> = [[4, 'w'], [3, 'h.'], [2, 'h'], [1.5, 'q.'], [1, 'q'], [0.5, 'e'], [0.25, 's']];

/** Una battuta di accompagnamento. `meter` è la lunghezza in battiti; 6/8 si conta in due. */
function patternBar(p: Pattern, chord: string, [a, b, c]: string[], bass: string, meter: number, compound: boolean): [string, string] {
  const long = DURATIONS.find(([d]) => d === meter)?.[1] ?? 'w';
  const low = `${bass}:${long}`;
  if (p === 'held') return [`${chord}:${long}`, low];
  if (compound) {
    if (p === 'quarters') return [`${chord}:q. ${chord}:q.`, low];
    if (p === 'bass-chord') return [`r:q. ${chord}:q.`, low];
    return [`${a}:e ${b}:e ${c}:e ${c}:e ${b}:e ${a}:e`, low];
  }
  if (p === 'quarters') return [Array(meter).fill(`${chord}:q`).join(' '), low];
  if (p === 'bass-chord') {
    if (meter === 3) return [`r:q ${chord}:q ${chord}:q`, low];
    if (meter === 2) return [`r:q ${chord}:q`, low];
    return [`r:q ${chord}:q r:q ${chord}:q`, `${bass}:h ${bass}:h`];
  }
  const wave = meter === 3 ? [a, b, c, b, c, b] : [a, b, c, b, a, b, c, b].slice(0, meter * 2);
  return [wave.map((n) => `${n}:e`).join(' '), low];
}

function write(chords: Array<Chord | null>, o: { fifths: number; mode?: 'major' | 'minor'; pattern: Pattern; bpm: number; title: string; time?: [number, number]; pickup?: number }): Score {
  const flats = o.fifths < 0;
  const nm = (m: number) => {
    const p = spellMidi(m, flats);
    return `${p.step}${p.alter > 0 ? '#' : p.alter < 0 ? 'b' : ''}${p.octave}`;
  };
  const time = o.time ?? [4, 4];
  const meter = (time[0] * 4) / time[1];
  const compound = time[1] === 8;
  const silence = (beats: number) => {
    const out: string[] = [];
    for (let left = beats; left > 0.01; ) {
      const [d, t] = DURATIONS.find(([x]) => x <= left + 0.01) ?? DURATIONS[DURATIONS.length - 1];
      out.push(`r:${t}`);
      left -= d;
    }
    return out.join(' ');
  };
  let near = 64;
  const rh: string[] = [];
  const lh: string[] = [];
  chords.forEach((c, i) => {
    if (!c || (i === 0 && o.pickup)) {
      const rest = silence(i === 0 && o.pickup ? o.pickup : meter);
      rh.push(rest);
      lh.push(rest);
      return;
    }
    const v = voicing(c, near);
    near = near * 0.5 + ((v[0] + v[1] + v[2]) / 3) * 0.5;
    const names = v.map(nm);
    const [r, l] = patternBar(o.pattern, names.join('+'), names, nm(36 + c.root + (c.root < 4 ? 12 : 0)), meter, compound);
    rh.push(r);
    lh.push(l);
  });
  return buildScore({ title: o.title, tempo: o.bpm, key: { fifths: o.fifths, mode: o.mode ?? 'major' }, time, pickup: o.pickup, rh: rh.join(' | '), lh: lh.join(' | ') });
}

export function accompanimentScore(degrees: number[], fifths: number, pattern: Pattern, bpm: number): { score: Score; chords: Chord[] } {
  const chords = progressionChords([...degrees, ...degrees], fifths);
  return { chords, score: write(chords, { fifths, pattern, bpm, title: tr('Accompagnamento') }) };
}

export interface MelodyNote {
  beat: number;
  length: number;
  midi: number;
}

/**
 * Accompagnare un brano: tu suoni gli accordi, l'app il tema. Un accordo per battuta,
 * ricavato dalle note. null se il metro cambia o non è tra quelli gestiti.
 */
export function songAccompaniment(song: Score, pattern: Pattern): { score: Score; chords: Array<Chord | null>; melody: MelodyNote[] } | null {
  const ms = song.measures;
  const { beats, beatType } = ms[Math.min(1, ms.length - 1)].timeSig;
  const meter = (beats * 4) / beatType;
  if (!['4/4', '3/4', '2/4', '6/8'].includes(`${beats}/${beatType}`)) return null;
  const regular = ms.every((m, i) => m.timeSig.beats === beats && m.timeSig.beatType === beatType && (Math.abs(m.length - meter) < 0.01 || (m.length < meter && (i === 0 || i === ms.length - 1))));
  if (!regular || Math.abs(song.key.fifths) > 6) return null;
  const pickup = ms[0].length < meter - 0.01 ? ms[0].length : undefined;
  if (pickup !== undefined && Math.abs(pickup * 4 - Math.round(pickup * 4)) > 0.01) return null;
  const chords = measureChords(song);
  if (pickup) chords[0] = null;
  const top = song.notes.filter((n) => !n.rest && !n.tieStop && n.midi !== undefined && handOfStaff(song, n.staff) === 'R');
  const melody = (top.length ? top : song.notes.filter((n) => !n.rest && !n.tieStop && n.midi !== undefined)).map((n) => ({ beat: n.onset, length: n.soundingDuration, midi: n.midi! }));
  const score = write(chords, { fifths: song.key.fifths, mode: song.key.mode, pattern, bpm: song.tempoBpm, title: song.title, time: [beats, beatType], pickup });
  return { score, chords, melody };
}
