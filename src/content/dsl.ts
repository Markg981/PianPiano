import {
  EPS,
  snap,
  type Hand,
  type Measure,
  type NoteType,
  type Pitch,
  type Score,
  type ScoreNote,
  type StaffInfo,
  type Step,
} from '../music/model';
import { pitchToMidi } from '../music/pitch';
import { fmt } from '../i18n';

/**
 * Piccola notazione testuale per scrivere i contenuti originali dell'app.
 *
 *   "C4:q E4+G4:h r:q | C4:h~ C4:h"
 *
 * - battute separate da `|`, eventi separati da spazi;
 * - evento = altezze `:` durata; altezze = `r` (pausa) oppure note unite da `+` (accordo);
 * - nota = lettera C–B, `#` o `b` facoltativo, ottava (C4 = Do centrale), `@dito` facoltativo;
 * - durata = w (4/4), h (2/4), q (1/4), e (1/8), s (1/16), con `.` per il punto;
 * - `!` dopo la durata = staccato (il puntino sopra la nota);
 * - `~` finale = legatura di valore verso la stessa nota dell'evento successivo;
 * - `(` davanti all'evento apre un arco di legato, `)` in fondo lo chiude: "(C4:q D4:q E4:h)".
 */
export interface PieceSpec {
  title: string;
  composer?: string;
  tempo: number;
  key?: { fifths: number; mode?: 'major' | 'minor' };
  time?: [number, number];
  /** Durata in quarti di un'eventuale battuta in levare iniziale. */
  pickup?: number;
  rh?: string;
  lh?: string;
}

const DURATIONS: Record<string, { beats: number; type: NoteType }> = {
  w: { beats: 4, type: 'whole' },
  h: { beats: 2, type: 'half' },
  q: { beats: 1, type: 'quarter' },
  e: { beats: 0.5, type: 'eighth' },
  s: { beats: 0.25, type: '16th' },
};

const TOKEN = /^(\(?)(r|[A-G][#b]?\d(?:@[1-5])?(?:\+[A-G][#b]?\d(?:@[1-5])?)*):([whqes])(\.?)(!?)(~?)(\)?)$/;
const NOTE = /^([A-G])([#b]?)(\d)(?:@([1-5]))?$/;

function parsePitch(text: string): { pitch: Pitch; fingering?: number } {
  const m = NOTE.exec(text);
  if (!m) throw new Error(fmt('Nota non valida: "{0}"', text));
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return {
    pitch: { step: m[1] as Step, alter, octave: Number(m[3]) },
    fingering: m[4] ? Number(m[4]) : undefined,
  };
}

export function buildScore(spec: PieceSpec): Score {
  const [beats, beatType] = spec.time ?? [4, 4];
  const nominal = (beats * 4) / beatType;
  const hands: Array<{ hand: Hand; src: string }> = [];
  if (spec.rh !== undefined) hands.push({ hand: 'R', src: spec.rh });
  if (spec.lh !== undefined) hands.push({ hand: 'L', src: spec.lh });
  if (hands.length === 0) throw new Error(fmt('{0}: serve almeno una mano (rh o lh).', spec.title));

  const parsed = hands.map((h) =>
    h.src
      .split('|')
      .map((m) => m.trim())
      .filter((m) => m.length > 0)
      .map((m) => m.split(/\s+/)),
  );
  const measureCount = Math.max(...parsed.map((p) => p.length));

  const measures: Measure[] = [];
  let start = 0;
  for (let i = 0; i < measureCount; i++) {
    const length = i === 0 && spec.pickup ? spec.pickup : nominal;
    measures.push({
      index: i,
      number: spec.pickup ? i : i + 1,
      start: snap(start),
      length,
      timeSig: { beats, beatType },
    });
    start += length;
  }

  const notes: ScoreNote[] = [];
  hands.forEach((h, hi) => {
    const staff = hi + 1;
    const staffNotes: ScoreNote[] = [];
    let slurOpen = false;
    for (const measure of measures) {
      const tokens = parsed[hi][measure.index];
      let n = 0;
      const nextId = () => `m${measure.index}-s${staff}-v1-n${n++}`;
      const base = { partIndex: 0, measureIndex: measure.index, staff, voice: 1, tieStop: false, dots: 0 };
      if (!tokens) {
        staffNotes.push({
          ...base,
          id: nextId(),
          onset: measure.start,
          duration: measure.length,
          soundingDuration: measure.length,
          rest: true,
          tieStart: false,
        });
        continue;
      }
      let pos = 0;
      for (const token of tokens) {
        const m = TOKEN.exec(token);
        if (!m) throw new Error(fmt('{0}: evento non valido "{1}" (battuta {2}).', spec.title, token, measure.number));
        const d = DURATIONS[m[3]];
        const dotted = m[4] === '.';
        const duration = dotted ? d.beats * 1.5 : d.beats;
        const onset = snap(measure.start + pos);
        const common = { ...base, onset, duration, soundingDuration: duration, type: d.type, dots: dotted ? 1 : 0 };
        const opens = m[1] === '(';
        const closes = m[7] === ')';
        if (m[2] === 'r') {
          if (opens || closes || m[5] === '!') throw new Error(fmt('{0}: evento non valido "{1}" (battuta {2}).', spec.title, token, measure.number));
          staffNotes.push({ ...common, id: nextId(), rest: true, tieStart: false });
        } else {
          if ((opens && slurOpen) || (closes && !slurOpen && !opens)) {
            throw new Error(fmt('{0}: evento non valido "{1}" (battuta {2}).', spec.title, token, measure.number));
          }
          m[2].split('+').forEach((text, k) => {
            const { pitch, fingering } = parsePitch(text);
            const note: ScoreNote = {
              ...common,
              id: nextId(),
              rest: false,
              pitch,
              midi: pitchToMidi(pitch),
              tieStart: m[6] === '~',
              fingering,
            };
            if (m[5] === '!') note.staccato = true;
            // L'arco si scrive una volta sola anche sopra un accordo.
            if (k === 0 && opens) note.slurStart = true;
            if (k === 0 && closes) note.slurStop = true;
            staffNotes.push(note);
          });
          if (opens) slurOpen = true;
          if (closes) slurOpen = false;
        }
        pos += duration;
      }
      if (Math.abs(pos - measure.length) > EPS) {
        throw new Error(
          fmt('{0}: battuta {1}, mano {2}: ', spec.title, measure.number, h.hand === 'R' ? 'destra' : 'sinistra') +
            fmt('durata {0} invece di {1}.', pos, measure.length),
        );
      }
    }
    if (slurOpen) throw new Error(`${spec.title}: arco di legato aperto e mai chiuso (mano ${h.hand === 'R' ? 'destra' : 'sinistra'}).`);
    // Legature di valore: collega ogni nota legata alla successiva nota uguale.
    const follower = (note: ScoreNote) =>
      staffNotes.find(
        (o) => !o.rest && o.midi === note.midi && Math.abs(o.onset - (note.onset + note.duration)) < EPS,
      );
    for (const note of staffNotes) {
      if (!note.tieStart) continue;
      const next = follower(note);
      if (!next) throw new Error(fmt('{0}: legatura senza nota di arrivo ({1}).', spec.title, note.id));
      next.tieStop = true;
    }
    for (const note of staffNotes) {
      if (note.rest || note.tieStop) continue;
      let cur = note;
      let sounding = note.duration;
      while (cur.tieStart) {
        const next = follower(cur);
        if (!next) break;
        sounding += next.duration;
        cur = next;
      }
      note.soundingDuration = snap(sounding);
    }
    notes.push(...staffNotes);
  });

  notes.sort((a, b) => a.onset - b.onset || a.staff - b.staff || (a.midi ?? -1) - (b.midi ?? -1));

  const staves: StaffInfo[] =
    hands.length === 2
      ? [
          { partIndex: 0, staff: 1, clef: 'treble', hand: 'R', handSource: 'explicit' },
          { partIndex: 0, staff: 2, clef: 'bass', hand: 'L', handSource: 'explicit' },
        ]
      : [
          {
            partIndex: 0,
            staff: 1,
            clef: hands[0].hand === 'R' ? 'treble' : 'bass',
            hand: hands[0].hand,
            handSource: 'explicit',
          },
        ];

  return {
    title: spec.title,
    composer: spec.composer,
    tempoBpm: spec.tempo,
    key: { fifths: spec.key?.fifths ?? 0, mode: spec.key?.mode ?? 'major', reliable: true },
    measures,
    notes,
    staves,
    totalBeats: snap(start),
    issues: [],
    origin: 'musicxml',
    transposedBy: 0,
  };
}
