import { IMPORT_LIMITS } from '../config';
import { splitHands, type RawNote } from '../music/midi-file/notate';
import { byOnset, melodyGrid, playable, simplifiedIssue, simplifyHands, sustain, type Version } from '../music/simplify';
import { buildMidiScore } from '../music/midi-file/parse';
import type { Score } from '../music/model';
import { ImportError } from '../music/musicxml/parse';
import { tr } from '../i18n';

/**
 * Dal risultato del servizio audio (note in secondi, battiti, accordi) a un brano per due
 * mani, in tre versioni. Battito e metro si possono correggere senza rianalizzare il file.
 */

export interface AudioAnalysis {
  version: 1;
  mode: 'piano' | 'song';
  seconds: number;
  melodyFrom: 'piano' | 'voice' | 'instrument';
  /** [inizio, fine, midi, velocity] in secondi. */
  notes: Array<[number, number, number, number]>;
  chords: Array<{ start: number; end: number; root: number; minor: boolean }>;
  beats: number[];
  beatsPerBar: number;
  firstDownbeat: number;
}


export interface ArrangeOptions {
  version: Version;
  /** Battiti rilevati per ogni battito scritto: 0.5 raddoppia la velocità, 2 la dimezza. */
  pulse: 0.5 | 1 | 2;
  beatsPerBar: 2 | 3 | 4;
  /** Sposta il primo battito della battuta. */
  shift: number;
}

export function defaultOptions(a: AudioAnalysis): ArrangeOptions {
  return { version: 'medium', pulse: 1, beatsPerBar: a.beatsPerBar === 3 ? 3 : 4, shift: 0 };
}

export function isAudioAnalysis(v: unknown): v is AudioAnalysis {
  const a = v as AudioAnalysis | null;
  return (
    typeof a === 'object' && a !== null && a.version === 1 && Array.isArray(a.notes) && Array.isArray(a.chords) &&
    Array.isArray(a.beats) && a.beats.length >= 2 && a.beats.every((b, i) => Number.isFinite(b) && (i === 0 || b > a.beats[i - 1])) &&
    a.notes.every((n) => Array.isArray(n) && n.length === 4 && n.every(Number.isFinite) && n[2] >= 0 && n[2] <= 127)
  );
}

/** Note di un accordo suonate quasi insieme: stesso attacco (secondi). */
const TOGETHER = 0.045;

type Beat = Omit<RawNote, 'hand'> & { velocity: number };

function median(list: number[]): number {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

function beatGrid(a: AudioAnalysis, o: ArrangeOptions): { at: (seconds: number) => number; bpm: number } {
  let beats = a.beats;
  // `anchor`: indice, tra i battiti scritti, di un primo battito di battuta.
  let anchor = a.firstDownbeat;
  if (o.pulse === 0.5) {
    beats = beats.flatMap((b, i) => (i + 1 < beats.length ? [b, (b + beats[i + 1]) / 2] : [b]));
    anchor *= 2;
  } else if (o.pulse === 2) {
    beats = beats.filter((_, i) => (i - anchor) % 2 === 0);
    anchor = Math.floor(anchor / 2);
  }
  anchor += o.shift;
  const steps = beats.slice(1).map((b, i) => b - beats[i]);
  const typical = median(steps) || 0.5;
  const at = (t: number): number => {
    if (t <= beats[0]) return (t - beats[0]) / typical - anchor;
    const last = beats.length - 1;
    if (t >= beats[last]) return last + (t - beats[last]) / typical - anchor;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid;
      else hi = mid;
    }
    return lo + (t - beats[lo]) / (beats[hi] - beats[lo]) - anchor;
  };
  return { at, bpm: Math.round(60 / typical) };
}

export function audioToScore(a: AudioAnalysis, title: string, o: ArrangeOptions): Score {
  const { at, bpm } = beatGrid(a, o);
  let group = -Infinity;
  const sorted = [...a.notes].sort((x, y) => x[0] - y[0]);
  const notes: Beat[] = sorted.map(([s, e, midi, velocity], i) => {
    if (s - group > TOGETHER) group = s;
    const onset = at(group);
    return { id: `a${i}`, onset, end: Math.max(at(e), onset + 0.1), midi, velocity };
  });
  const chords = a.chords.map((c) => ({ ...c, from: Math.round(at(c.start)), to: Math.round(at(c.end)) })).filter((c) => c.to > c.from);

  // La prima battuta contiene il primo suono: il silenzio iniziale si toglie, a battute intere.
  const first = Math.min(...notes.map((n) => n.onset), ...chords.map((c) => c.from));
  if (!Number.isFinite(first)) throw new ImportError('no-notes', tr('Nel file non sono state riconosciute note.'));
  const origin = Math.floor((first + 0.1) / o.beatsPerBar) * o.beatsPerBar;
  const move = <T extends Beat>(n: T): T => ({ ...n, onset: Math.max(0, n.onset - origin), end: n.end - origin });
  const placed = notes.map(move);

  const raw =
    a.mode === 'piano'
      ? pianoVersion(placed, o, bpm)
      : songVersion(placed, chords.map((c) => ({ ...c, from: c.from - origin, to: c.to - origin })), o, bpm);
  if (raw.length === 0) throw new ImportError('no-notes', tr('Nel file non sono state riconosciute note.'));
  if (raw.length > IMPORT_LIMITS.maxNotes) throw new ImportError('too-complex', tr('Il brano ha troppe note per l’importazione.'));

  const score = buildMidiScore(raw, {
    title,
    tempoBpm: Math.max(20, Math.min(300, bpm)),
    timeSig: { beats: o.beatsPerBar, beatType: 4 },
    key: null,
  });
  const message =
    a.mode === 'piano'
      ? tr('Spartito ricavato dalla registrazione: può contenere note in più, mancanti o con un ritmo impreciso.')
      : a.melodyFrom === 'voice'
        ? tr('Arrangiamento ricavato dalla canzone: la destra segue la voce, la sinistra gli accordi riconosciuti. Alcune note o accordi possono essere sbagliati.')
        : tr('Nel file non si sente una voce: la melodia è ricavata dagli strumenti ed è la parte meno affidabile.');
  return {
    ...score,
    issues: [
      { code: 'audio-transcribed', severity: 'warning', message },
      ...score.issues.filter((i) => i.code !== 'midi-transcribed' && i.code !== 'no-key'),
      ...simplifiedIssue(o.version),
    ],
  };
}

function pianoVersion(notes: Beat[], o: ArrangeOptions, bpm: number): RawNote[] {
  const split = splitHands(notes);
  if (o.version === 'full') return playable(split);
  const force = new Map(notes.map((n) => [n.id, n.velocity]));
  return simplifyHands(split, { version: o.version, barLength: o.beatsPerBar, bpm, force });
}

type BeatChord = { from: number; to: number; root: number; minor: boolean };

function songVersion(notes: Beat[], chords: BeatChord[], o: ArrangeOptions, bpm: number): RawNote[] {
  // La voce si sposta a ottave intere nel registro comodo della mano destra.
  const center = median(notes.map((n) => n.midi));
  const lift = notes.length ? Math.round((71 - center) / 12) * 12 : 0;
  let melody: RawNote[] = notes.map((n) => ({ ...n, midi: n.midi + lift, hand: 'R' as const })).filter((n) => n.midi >= 57 && n.midi <= 96);
  if (o.version !== 'full') {
    const groups = byOnset(melody.map((n) => ({ ...n, onset: Math.max(0, melodyGrid(o.version, bpm)(n.onset)) }))).map((g) => [
      g.reduce((a, b) => (b.end - b.onset > a.end - a.onset ? b : a)),
    ]);
    melody = sustain(groups, 4);
  }
  const left: RawNote[] = [];
  const add = (onset: number, end: number, midi: number) =>
    left.push({ id: `c${left.length}`, onset, end, midi, hand: 'L' });
  const bar = o.beatsPerBar;
  let previous = 48;
  for (const c of chords) {
    // Fondamentale tra Fa2 e Mi3, vicino alla precedente.
    const root = [c.root + 36, c.root + 48].filter((m) => m >= 41 && m <= 52).sort((a, b) => Math.abs(a - previous) - Math.abs(b - previous))[0] ?? c.root + 36;
    previous = root;
    const third = root + (c.minor ? 3 : 4);
    const fifth = root + 7;
    for (let start = Math.max(0, c.from); start < c.to; ) {
      const end = Math.min(c.to, (Math.floor(start / bar) + 1) * bar);
      if (o.version === 'easy') add(start, end, root);
      else if (o.version === 'medium') {
        add(start, end, root);
        add(start, end, fifth);
      } else {
        // Accordo spezzato, una croma per nota: fondamentale, quinta, ottava, terza (e ritorno in 3/4).
        const pattern = [root, fifth, root + 12, third + 12, root + 12, fifth];
        for (let t = start, k = 0; t < end - 1e-6; t += 0.5, k++) add(t, t + 0.5, pattern[k % (bar === 3 ? 6 : 4)]);
      }
      start = end;
    }
  }
  return [...melody, ...left];
}
