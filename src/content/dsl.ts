import {
  EPS,
  snap,
  type DynamicLevel,
  type FormMark,
  type Hand,
  type Measure,
  type NoteType,
  type Pitch,
  type Score,
  type ScoreDynamics,
  type ScoreNote,
  type StaffInfo,
  type Step,
} from '../music/model';
import { unfoldScore } from '../music/form';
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
 * - durata = w (4/4), h (2/4), q (1/4), e (1/8), s (1/16), z (1/32), con `.` per il punto;
 * - `t` dopo la durata = nota di terzina (tre al posto di due): "C4:et D4:et E4:et" dura un quarto;
 * - `!` dopo la durata = staccato (il puntino sopra la nota);
 * - `~` finale = legatura di valore verso la stessa nota dell'evento successivo;
 * - `(` davanti all'evento apre un arco di legato, `)` in fondo lo chiude: "(C4:q D4:q E4:h)";
 * - `^p`, `^mf`, `^f`… = segno di dinamica sull'evento che segue; `^<` apre un crescendo, `^>` un
 *   diminuendo, `^!` li chiude (li chiude anche il segno di dinamica successivo);
 * - seconda voce (`rh2`, `lh2`): `x:durata` è uno spazio vuoto che non si vede, `_` una battuta
 *   intera in cui la voce tace.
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
  /** Seconda voce sullo stesso pentagramma: note tenute sotto (o sopra) le altre. */
  rh2?: string;
  lh2?: string;
  /** Segni di forma. I numeri sono quelli delle battute come le vede l'allievo. */
  form?: {
    /** Tratti con il ritornello: [prima battuta, ultima battuta]. */
    repeat?: Array<[number, number]>;
    /** Finali alternativi: le battute della prima volta (che chiudono un ritornello) e quelle della seconda. */
    endings?: Array<{ first: [number, number]; second: [number, number] }>;
    /** «Fine» alla fine di questa battuta e «D.C. al Fine» in fondo al brano. */
    fine?: number;
  };
}

const DURATIONS: Record<string, { beats: number; type: NoteType }> = {
  w: { beats: 4, type: 'whole' },
  h: { beats: 2, type: 'half' },
  q: { beats: 1, type: 'quarter' },
  e: { beats: 0.5, type: 'eighth' },
  s: { beats: 0.25, type: '16th' },
  z: { beats: 0.125, type: '32nd' },
};

const TOKEN = /^(\(?)(r|x|[A-G][#b]?\d(?:@[1-5])?(?:\+[A-G][#b]?\d(?:@[1-5])?)*):([whqesz])(t?)(\.?)(!?)(~?)(\)?)$/;
const DYNAMIC = /^\^(pp|p|mp|mf|f|ff|<|>|!)$/;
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
  const hands: Array<{ hand: Hand; src: string; second?: string }> = [];
  if (spec.rh !== undefined) hands.push({ hand: 'R', src: spec.rh, second: spec.rh2 });
  if (spec.lh !== undefined) hands.push({ hand: 'L', src: spec.lh, second: spec.lh2 });
  if (hands.length === 0) throw new Error(fmt('{0}: serve almeno una mano (rh o lh).', spec.title));

  const split = (src: string) =>
    src
      .split('|')
      .map((m) => m.trim())
      .filter((m) => m.length > 0)
      .map((m) => m.split(/\s+/));
  const voices = hands.flatMap((h, hi) => [
    { hand: h.hand, staff: hi + 1, voice: 1, tokens: split(h.src) },
    ...(h.second !== undefined ? [{ hand: h.hand, staff: hi + 1, voice: 2, tokens: split(h.second) }] : []),
  ]);
  const measureCount = Math.max(...voices.map((v) => v.tokens.length));

  // La lunghezza di ogni battuta viene dal suo contenuto: può essere più corta del metro solo
  // l'anacrusi, l'ultima battuta e quelle che chiudono un ritornello o un finale (completano l'anacrusi).
  const mayBeShort = new Set<number>([measureCount - 1]);
  if (spec.pickup) mayBeShort.add(0);
  const numberAt = (i: number) => (spec.pickup ? i : i + 1);
  for (const [a, b] of spec.form?.repeat ?? []) {
    mayBeShort.add(b - numberAt(0));
    // Anche la battuta che apre un ritornello può essere un levare.
    mayBeShort.add(a - numberAt(0));
  }
  for (const e of spec.form?.endings ?? []) {
    mayBeShort.add(e.first[1] - numberAt(0));
    mayBeShort.add(e.second[1] - numberAt(0));
  }
  if (spec.form?.fine !== undefined) mayBeShort.add(spec.form.fine - numberAt(0));
  const contentLength = (tokens: string[] | undefined): number | null => {
    if (!tokens || (tokens.length === 1 && tokens[0] === '_')) return null;
    let sum = 0;
    for (const token of tokens) {
      const m = TOKEN.exec(token);
      if (!m) continue;
      const d = DURATIONS[m[3]].beats;
      sum += m[4] === 't' ? (d * 2) / 3 : m[5] === '.' ? d * 1.5 : d;
    }
    return sum;
  };

  const measures: Measure[] = [];
  let start = 0;
  for (let i = 0; i < measureCount; i++) {
    const wanted = i === 0 && spec.pickup ? spec.pickup : nominal;
    const found = contentLength(voices[0].tokens[i]);
    const length = found !== null && found < wanted - 1e-4 && mayBeShort.has(i) && i > 0 ? snap(found) : wanted;
    measures.push({
      index: i,
      number: numberAt(i),
      start: snap(start),
      length,
      timeSig: { beats, beatType },
    });
    start += length;
  }

  const notes: ScoreNote[] = [];
  const dynamics: ScoreDynamics = { marks: [], hairpins: [] };
  let hairpin: { start: number; kind: 'cresc' | 'dim' } | null = null;
  const closeHairpin = (at: number) => {
    if (hairpin && at > hairpin.start + EPS) dynamics.hairpins.push({ ...hairpin, end: snap(at) });
    hairpin = null;
  };
  for (const v of voices) {
    const { staff, voice } = v;
    const handName = v.hand === 'R' ? 'destra' : 'sinistra';
    const staffNotes: ScoreNote[] = [];
    let slurOpen = false;
    for (const measure of measures) {
      const tokens = v.tokens[measure.index];
      let n = 0;
      const nextId = () => `m${measure.index}-s${staff}-v${voice}-n${n++}`;
      const base = { partIndex: 0, measureIndex: measure.index, staff, voice, tieStop: false, dots: 0 };
      if (!tokens || (tokens.length === 1 && tokens[0] === '_')) {
        // La seconda voce può tacere senza scrivere nulla; la prima lascia una pausa di battuta.
        if (voice === 1) {
          staffNotes.push({
            ...base,
            id: nextId(),
            onset: measure.start,
            duration: measure.length,
            soundingDuration: measure.length,
            rest: true,
            tieStart: false,
          });
        }
        continue;
      }
      let pos = 0;
      for (const token of tokens) {
        const bad = () => new Error(fmt('{0}: evento non valido "{1}" (battuta {2}).', spec.title, token, measure.number));
        const dyn = DYNAMIC.exec(token);
        if (dyn) {
          const at = snap(measure.start + pos);
          if (dyn[1] === '<' || dyn[1] === '>') {
            closeHairpin(at);
            hairpin = { start: at, kind: dyn[1] === '<' ? 'cresc' : 'dim' };
          } else if (dyn[1] === '!') {
            closeHairpin(at);
          } else {
            closeHairpin(at);
            dynamics.marks.push({ onset: at, level: dyn[1] as DynamicLevel });
          }
          continue;
        }
        const m = TOKEN.exec(token);
        if (!m) throw bad();
        const d = DURATIONS[m[3]];
        const triplet = m[4] === 't';
        const dotted = m[5] === '.';
        if (triplet && dotted) throw bad();
        const duration = triplet ? (d.beats * 2) / 3 : dotted ? d.beats * 1.5 : d.beats;
        const onset = snap(measure.start + pos);
        const common = {
          ...base,
          onset,
          duration: snap(duration),
          soundingDuration: snap(duration),
          type: d.type,
          dots: dotted ? 1 : 0,
          ...(triplet ? { tuplet: { actual: 3, normal: 2 } } : {}),
        };
        const opens = m[1] === '(';
        const closes = m[8] === ')';
        if (m[2] === 'x') {
          if (opens || closes || m[6] === '!' || m[7] === '~') throw bad();
        } else if (m[2] === 'r') {
          if (opens || closes || m[6] === '!') throw bad();
          staffNotes.push({ ...common, id: nextId(), rest: true, tieStart: false });
        } else {
          if ((opens && slurOpen) || (closes && !slurOpen && !opens)) throw bad();
          m[2].split('+').forEach((text, k) => {
            const { pitch, fingering } = parsePitch(text);
            const note: ScoreNote = {
              ...common,
              id: nextId(),
              rest: false,
              pitch,
              midi: pitchToMidi(pitch),
              tieStart: m[7] === '~',
              fingering,
            };
            if (m[6] === '!') note.staccato = true;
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
      if (Math.abs(pos - measure.length) > 1e-4) {
        throw new Error(
          fmt('{0}: battuta {1}, mano {2}: ', spec.title, measure.number, handName) +
            fmt('durata {0} invece di {1}.', Math.round(pos * 1000) / 1000, measure.length),
        );
      }
    }
    if (slurOpen) throw new Error(`${spec.title}: arco di legato aperto e mai chiuso (mano ${handName}).`);
    // Legature di valore: collega ogni nota legata alla successiva nota uguale.
    const follower = (note: ScoreNote) =>
      staffNotes.find(
        (o) => !o.rest && o.midi === note.midi && Math.abs(o.onset - (note.onset + note.duration)) < 1e-4,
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
  }
  closeHairpin(start);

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

  const written: Score = {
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
    ...(dynamics.marks.length || dynamics.hairpins.length ? { dynamics } : {}),
  };
  return spec.form ? unfoldScore(written, formMarks(spec, measures)) : written;
}

/** Dai numeri di battuta dello `spec.form` ai segni battuta per battuta. */
function formMarks(spec: PieceSpec, measures: Measure[]): FormMark[] {
  const marks: FormMark[] = measures.map(() => ({}));
  const at = (number: number) => {
    const i = measures.findIndex((m) => m.number === number);
    if (i < 0) throw new Error(`${spec.title}: la battuta ${number} indicata nella forma non esiste.`);
    return i;
  };
  for (const [a, b] of spec.form?.repeat ?? []) {
    // All'inizio del brano il segno di apertura per consuetudine non si scrive.
    if (at(a) > 0) marks[at(a)].repeatStart = true;
    marks[at(b)].repeatEnd = 2;
  }
  for (const e of spec.form?.endings ?? []) {
    for (let i = at(e.first[0]); i <= at(e.first[1]); i++) marks[i].ending = [1];
    for (let i = at(e.second[0]); i <= at(e.second[1]); i++) marks[i].ending = [2];
    marks[at(e.first[0])].endingOpen = true;
    marks[at(e.first[1])].endingClose = 'stop';
    marks[at(e.first[1])].repeatEnd = 2;
    marks[at(e.second[0])].endingOpen = true;
    marks[at(e.second[1])].endingClose = 'discontinue';
  }
  if (spec.form?.fine !== undefined) {
    marks[at(spec.form.fine)].fine = true;
    marks[marks.length - 1].dacapo = true;
  }
  return marks;
}
