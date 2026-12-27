import { IMPORT_LIMITS } from '../../config';
import {
  DYNAMIC_LEVELS,
  EPS,
  snap,
  type DynamicLevel,
  type FormMark,
  type Hand,
  type HandSource,
  type KeyInfo,
  type Measure,
  type NoteType,
  type Pitch,
  type Score,
  type ScoreDynamics,
  type ScoreIssue,
  type ScoreNote,
  type StaffInfo,
  type Step,
} from '../model';
import { changesOrder, unfoldScore } from '../form';
import { pitchToMidi, STEPS } from '../pitch';
import { tr } from '../../i18n';

/**
 * Importazione MusicXML non compresso (score-partwise).
 *
 * Sottoinsieme supportato: note, accordi, pause, alterazioni, legature di valore,
 * battute (anche in levare), cambi di metro, gruppi irregolari semplici, diteggiature
 * e fino a due pentagrammi nella parte pianistica.
 * Ritornelli, volte e salti (D.C., D.S., Coda, Fine) NON vengono eseguiti: sono
 * segnalati con gravità "sequence" e la pratica richiede una conferma esplicita.
 */

export type ImportErrorCode =
  | 'too-large'
  | 'compressed-mxl'
  | 'invalid-xml'
  | 'not-musicxml'
  | 'timewise'
  | 'no-parts'
  | 'no-notes'
  | 'too-complex'
  | 'invalid-midi'
  | 'unsupported-format';

export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, message: string) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

const NOTE_TYPES: NoteType[] = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd'];

function childElements(el: Element): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i];
    if (n.nodeType === 1) out.push(n as Element);
  }
  return out;
}
function child(el: Element, name: string): Element | undefined {
  return childElements(el).find((c) => c.tagName === name);
}
function children(el: Element, name: string): Element[] {
  return childElements(el).filter((c) => c.tagName === name);
}
function text(el: Element | undefined): string {
  return (el?.textContent ?? '').trim();
}
function num(el: Element | undefined, fallback = NaN): number {
  const v = parseFloat(text(el));
  return Number.isFinite(v) ? v : fallback;
}

interface RawNote {
  partIndex: number;
  measureIndex: number;
  localStaff: number;
  voice: number;
  /** Posizione nella battuta, in battiti. */
  rel: number;
  duration: number;
  rest: boolean;
  pitch?: Pitch;
  tieStart: boolean;
  tieStop: boolean;
  type?: NoteType;
  dots: number;
  fingering?: number;
  tuplet?: { actual: number; normal: number };
  staccato?: boolean;
  slurStart?: boolean;
  slurStop?: boolean;
}

interface RawMeasure {
  numberAttr: string;
  implicit: boolean;
  timeSig: { beats: number; beatType: number };
  /** Posizione massima raggiunta dal contenuto, in battiti. */
  extent: number;
  /** Ritornelli, finali, «Fine» e «D.C.» scritti in questa battuta. */
  mark: FormMark;
  /** Salti che non vengono eseguiti (Segno, Coda): il brano resta nell'ordine scritto. */
  jump: boolean;
  /** Segni di dinamica e forcelle, con la posizione nella battuta (in battiti). */
  dynamics: Array<{ rel: number; level: DynamicLevel }>;
  wedges: Array<{ rel: number; type: 'crescendo' | 'diminuendo' | 'stop' }>;
}

interface RawPart {
  index: number;
  name: string;
  staves: number;
  clefs: Map<number, 'treble' | 'bass'>;
  notes: RawNote[];
  measures: RawMeasure[];
}

class IssueBag {
  private readonly map = new Map<string, ScoreIssue>();
  add(issue: ScoreIssue): void {
    const existing = this.map.get(issue.code);
    if (!existing) {
      this.map.set(issue.code, { ...issue, measures: issue.measures ? [...issue.measures] : undefined });
      return;
    }
    if (issue.measures) {
      const set = new Set([...(existing.measures ?? []), ...issue.measures]);
      existing.measures = [...set].sort((a, b) => a - b);
    }
  }
  list(): ScoreIssue[] {
    const order = { sequence: 0, warning: 1, info: 2 } as const;
    return [...this.map.values()].sort((a, b) => order[a.severity] - order[b.severity]);
  }
}


export interface ParseOptions {
  /** Titolo di ripiego (es. nome del file) se il file non ne dichiara uno. */
  fallbackTitle?: string;
}

export function parseMusicXml(xml: string, options: ParseOptions = {}): Score {
  if (xml.length > IMPORT_LIMITS.maxFileBytes) {
    throw new ImportError(
      'too-large',
      tr('Il file supera il limite di {0} MB.', Math.round(IMPORT_LIMITS.maxFileBytes / 1024 / 1024)),
    );
  }
  if (xml.startsWith('PK')) {
    throw new ImportError(
      'compressed-mxl',
      tr('Questo è un archivio compresso, non un MusicXML. Se è un file .mxl, controlla che il nome finisca con .mxl e riprova.'),
    );
  }
  const trimmed = xml.replace(/^﻿/, '').trimStart();
  if (!trimmed.startsWith('<')) {
    throw new ImportError('invalid-xml', tr('Il file non contiene XML valido.'));
  }

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(trimmed, 'application/xml');
  } catch {
    throw new ImportError('invalid-xml', tr('Il file non contiene XML valido.'));
  }
  const root = doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length > 0) {
    throw new ImportError('invalid-xml', tr('Il file non contiene XML valido: controlla che non sia troncato o danneggiato.'));
  }
  if (root.tagName === 'score-timewise') {
    throw new ImportError(
      'timewise',
      tr('Il file usa il formato MusicXML "timewise", non supportato. Esportalo come "partwise" (è il formato predefinito di quasi tutti i programmi).'),
    );
  }
  if (root.tagName !== 'score-partwise') {
    throw new ImportError('not-musicxml', tr('Il file è XML ma non è uno spartito MusicXML (manca l\'elemento score-partwise).'));
  }

  const issues = new IssueBag();
  const partEls = children(root, 'part');
  if (partEls.length === 0) throw new ImportError('no-parts', tr('Lo spartito non contiene parti.'));
  if (partEls.length > IMPORT_LIMITS.maxParts) {
    throw new ImportError('too-complex', tr('Lo spartito contiene {0} parti: il limite è {1}.', partEls.length, IMPORT_LIMITS.maxParts));
  }
  const measureCount = Math.max(...partEls.map((p) => children(p, 'measure').length));
  if (measureCount > IMPORT_LIMITS.maxMeasures) {
    throw new ImportError('too-complex', tr('Lo spartito ha {0} battute: il limite è {1}.', measureCount, IMPORT_LIMITS.maxMeasures));
  }

  const partNames = new Map<string, string>();
  const partList = child(root, 'part-list');
  if (partList) {
    for (const sp of children(partList, 'score-part')) {
      partNames.set(sp.getAttribute('id') ?? '', text(child(sp, 'part-name')));
    }
  }

  // --- Lettura di tutte le parti -----------------------------------------
  const header = { key: undefined as KeyInfo | undefined, tempo: undefined as number | undefined };
  const rawParts: RawPart[] = partEls.map((el, index) =>
    readPart(el, index, partNames.get(el.getAttribute('id') ?? '') ?? '', issues, header),
  );

  // --- Scelta delle parti da usare ---------------------------------------
  const withNotes = rawParts.filter((p) => p.notes.some((n) => !n.rest));
  if (withNotes.length === 0) throw new ImportError('no-notes', tr('Lo spartito non contiene note suonabili.'));

  let selected: RawPart[];
  const grand = withNotes.find((p) => p.staves >= 2);
  if (grand) {
    selected = [grand];
  } else if (withNotes.length === 2) {
    selected = withNotes;
  } else {
    selected = [withNotes[0]];
  }
  if (selected.length < withNotes.length) {
    const used = selected.map((p) => p.name || tr('parte {0}', p.index + 1)).join(', ');
    issues.add({
      code: 'parts-ignored',
      severity: 'warning',
      message: tr('Il file contiene {0} parti: viene usata solo {1}. Le altre parti non sono mostrate né valutate.', withNotes.length, used),
    });
  }
  if (selected.some((p) => p.staves > 2)) {
    issues.add({
      code: 'extra-staves',
      severity: 'warning',
      message: tr('La parte ha più di due pentagrammi: vengono usati solo i primi due.'),
    });
  }

  // --- Mappa pentagrammi normalizzati ------------------------------------
  const staves: StaffInfo[] = [];
  const staffKey = (partIndex: number, localStaff: number) => `${partIndex}:${localStaff}`;
  const staffMap = new Map<string, number>();
  if (selected.length === 1) {
    const p = selected[0];
    const count = Math.min(2, p.staves);
    for (let s = 1; s <= count; s++) {
      staffMap.set(staffKey(p.index, s), s);
      const clef = p.clefs.get(s) ?? (s === 1 ? 'treble' : 'bass');
      let hand: Hand;
      let handSource: HandSource;
      if (count === 2) {
        hand = s === 1 ? 'R' : 'L';
        handSource = 'staff';
      } else {
        hand = clef === 'bass' ? 'L' : 'R';
        handSource = 'clef';
      }
      staves.push({ partIndex: p.index, staff: s, clef, hand, handSource });
    }
  } else {
    selected.forEach((p, i) => {
      staffMap.set(staffKey(p.index, 1), i + 1);
      staves.push({
        partIndex: p.index,
        staff: i + 1,
        clef: p.clefs.get(1) ?? (i === 0 ? 'treble' : 'bass'),
        hand: i === 0 ? 'R' : 'L',
        handSource: 'staff',
      });
    });
  }
  issues.add({
    code: 'hands-assumed',
    severity: 'info',
    message:
      staves.length === 2
        ? tr('Le mani sono state assegnate in base al pentagramma (superiore = destra, inferiore = sinistra). Se non è corretto, puoi scambiarle nelle opzioni di pratica.')
        : staves[0].hand === 'R'
          ? tr('La mano (destra) è stata dedotta dalla chiave. Puoi cambiarla nelle opzioni di pratica.')
          : tr('La mano (sinistra) è stata dedotta dalla chiave. Puoi cambiarla nelle opzioni di pratica.'),
  });

  // --- Battute ------------------------------------------------------------
  // Chi chiude un ritornello o un finale può essere più corta: completa l'anacrusi del tratto ripetuto.
  const closesRepeat = (r: RawMeasure | undefined) => !!r && (!!r.mark.repeatEnd || !!r.mark.endingClose || !!r.mark.fine || !!r.mark.dacapo);
  const measures: Measure[] = [];
  let cursor = 0;
  const numbers: number[] = [];
  for (let m = 0; m < measureCount; m++) {
    const raws = selected.map((p) => p.measures[m]).filter(Boolean);
    const first = raws[0];
    const timeSig = first?.timeSig ?? measures[m - 1]?.timeSig ?? { beats: 4, beatType: 4 };
    const nominal = snap((timeSig.beats * 4) / timeSig.beatType);
    const extent = snap(Math.max(0, ...raws.map((r) => r.extent)));
    const implicit = raws.some((r) => r.implicit);
    let length = nominal;
    if (extent > nominal + EPS) length = extent;
    else if (extent > EPS && extent < nominal - EPS && (implicit || m === 0 || m === measureCount - 1 || closesRepeat(first))) length = extent;
    measures.push({ index: m, number: m + 1, start: cursor, length, timeSig });
    numbers.push(parseInt(first?.numberAttr ?? '', 10));
    cursor = snap(cursor + length);
  }
  // Usa i numeri del file solo se sono interi strettamente crescenti.
  const numbersUsable = numbers.every((n, i) => Number.isFinite(n) && (i === 0 || n > numbers[i - 1]));
  if (numbersUsable) measures.forEach((m, i) => (m.number = numbers[i]));
  else if (measures.length > 1 && measures[0].length < snap((measures[0].timeSig.beats * 4) / measures[0].timeSig.beatType) - EPS) {
    measures.forEach((m, i) => (m.number = i)); // anacrusi = battuta 0
  }

  // --- Note ----------------------------------------------------------------
  const notes: ScoreNote[] = [];
  const counters = new Map<string, number>();
  for (const p of selected) {
    for (const r of p.notes) {
      const staff = staffMap.get(staffKey(p.index, r.localStaff));
      if (!staff) continue; // pentagramma oltre il secondo
      const measure = measures[r.measureIndex];
      const ck = `${r.measureIndex}-${staff}-${r.voice}`;
      const n = counters.get(ck) ?? 0;
      counters.set(ck, n + 1);
      const duration = snap(r.duration);
      notes.push({
        id: `m${r.measureIndex}-s${staff}-v${r.voice}-n${n}`,
        partIndex: p.index,
        measureIndex: r.measureIndex,
        staff,
        voice: r.voice,
        onset: snap(measure.start + r.rel),
        duration,
        rest: r.rest,
        midi: r.pitch ? pitchToMidi(r.pitch) : undefined,
        pitch: r.pitch,
        tieStart: r.tieStart,
        tieStop: r.tieStop,
        soundingDuration: duration,
        type: r.type,
        dots: r.dots,
        fingering: r.fingering,
        tuplet: r.tuplet,
        ...(r.staccato ? { staccato: true } : {}),
        ...(r.slurStart ? { slurStart: true } : {}),
        ...(r.slurStop ? { slurStop: true } : {}),
      });
    }
  }
  if (notes.length > IMPORT_LIMITS.maxNotes) {
    throw new ImportError('too-complex', tr('Lo spartito contiene {0} note e pause: il limite è {1}.', notes.length, IMPORT_LIMITS.maxNotes));
  }
  notes.sort((a, b) => a.onset - b.onset || a.staff - b.staff || (a.midi ?? -1) - (b.midi ?? -1));
  resolveTies(notes, issues, measures);

  const outOfMidi = notes.some((n) => n.midi !== undefined && (n.midi < 0 || n.midi > 127));
  if (outOfMidi) throw new ImportError('too-complex', tr('Lo spartito contiene note fuori dall\'intervallo MIDI 0–127.'));

  const title =
    text(child(child(root, 'work') ?? root, 'work-title')) ||
    text(child(root, 'movement-title')) ||
    options.fallbackTitle ||
    tr('Brano senza titolo');
  const identification = child(root, 'identification');
  const composer = identification
    ? text(children(identification, 'creator').find((c) => (c.getAttribute('type') ?? 'composer') === 'composer'))
    : '';

  const key: KeyInfo = header.key ?? { fifths: 0, mode: 'major', reliable: false };
  if (!header.key) {
    issues.add({
      code: 'no-key',
      severity: 'info',
      message: tr('Il file non dichiara una tonalità: i gradi della scala 1–7 non sono disponibili, vengono usati i nomi delle note.'),
    });
  }

  // --- Dinamica -------------------------------------------------------------
  const lead = selected[0];
  const dynamics: ScoreDynamics = { marks: [], hairpins: [] };
  let wedge: { start: number; kind: 'cresc' | 'dim' } | null = null;
  lead.measures.forEach((raw, m) => {
    const measure = measures[m];
    if (!measure) return;
    const at = (rel: number) => snap(measure.start + Math.min(Math.max(0, rel), measure.length));
    for (const d of raw.dynamics) dynamics.marks.push({ onset: at(d.rel), level: d.level });
    for (const w of raw.wedges) {
      if (wedge && at(w.rel) > wedge.start + EPS) dynamics.hairpins.push({ ...wedge, end: at(w.rel) });
      wedge = w.type === 'stop' ? null : { start: at(w.rel), kind: w.type === 'crescendo' ? 'cresc' : 'dim' };
    }
  });
  const openWedge = wedge as { start: number; kind: 'cresc' | 'dim' } | null;
  if (openWedge && cursor > openWedge.start + EPS) dynamics.hairpins.push({ ...openWedge, end: cursor });
  dynamics.marks.sort((a, b) => a.onset - b.onset);

  // --- Ritornelli, finali e Da Capo -------------------------------------------
  const marks: FormMark[] = lead.measures.slice(0, measureCount).map((r) => ({ ...r.mark }));
  while (marks.length < measureCount) marks.push({});
  // Un finale lungo più battute: quelle in mezzo stanno sotto la stessa parentesi.
  let under: number[] | undefined;
  for (const mark of marks) {
    if (mark.ending && mark.endingOpen) under = mark.ending;
    else if (under && !mark.ending) mark.ending = under;
    if (mark.endingClose) under = undefined;
  }
  const jumps = lead.measures.flatMap((r, m) => (r.jump ? [m + 1] : []));

  const written: Score = {
    title,
    composer: composer || undefined,
    tempoBpm: clampTempo(header.tempo ?? 90),
    key,
    measures,
    notes,
    staves,
    totalBeats: cursor,
    issues: [],
    origin: 'musicxml',
    transposedBy: 0,
    ...(dynamics.marks.length || dynamics.hairpins.length ? { dynamics } : {}),
  };
  let score = written;
  if (jumps.length > 0) {
    issues.add({
      code: 'jumps',
      severity: 'sequence',
      message: tr('Il brano contiene salti al Segno o alla Coda, che non sono gestiti: le battute vengono proposte una sola volta, nell\'ordine in cui sono scritte.'),
      measures: jumps,
    });
  } else if (changesOrder(marks)) {
    const unfolded = unfoldScore(written, marks);
    if (unfolded !== written && unfolded.measures.length <= IMPORT_LIMITS.maxMeasures * 2 && unfolded.notes.length <= IMPORT_LIMITS.maxNotes * 2) {
      score = unfolded;
      issues.add({
        code: 'repeats-unfolded',
        severity: 'info',
        message: tr('Il brano contiene ritornelli: PianPiano li esegue nell\'ordine in cui si suonano, e sullo spartito il cursore torna indietro insieme a te.'),
      });
    } else {
      issues.add({
        code: 'repeats',
        severity: 'sequence',
        message: tr('I ritornelli di questo brano non si riescono a svolgere: le battute vengono proposte una sola volta, nell\'ordine in cui sono scritte.'),
      });
    }
  }
  return { ...score, issues: issues.list() };
}

function clampTempo(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return 90;
  return Math.max(20, Math.min(300, Math.round(bpm)));
}

function readPart(
  partEl: Element,
  index: number,
  name: string,
  issues: IssueBag,
  header: { key?: KeyInfo; tempo?: number },
): RawPart {
  const part: RawPart = { index, name, staves: 1, clefs: new Map(), notes: [], measures: [] };
  let divisions = 1;
  let timeSig = { beats: 4, beatType: 4 };

  children(partEl, 'measure').forEach((mEl, measureIndex) => {
    const measureNo = measureIndex + 1;
    let pos = 0; // battiti dall'inizio della battuta
    let extent = 0;
    let lastOnset = 0;
    const raw: RawMeasure = {
      numberAttr: mEl.getAttribute('number') ?? '',
      implicit: mEl.getAttribute('implicit') === 'yes',
      timeSig,
      extent: 0,
      mark: {},
      jump: false,
      dynamics: [],
      wedges: [],
    };

    for (const el of childElements(mEl)) {
      switch (el.tagName) {
        case 'attributes': {
          const d = num(child(el, 'divisions'));
          if (Number.isFinite(d) && d > 0) divisions = d;
          const st = num(child(el, 'staves'));
          if (Number.isFinite(st) && st >= 1) part.staves = Math.max(part.staves, Math.round(st));
          const keyEl = child(el, 'key');
          if (keyEl) {
            const fifths = num(child(keyEl, 'fifths'));
            const modeText = text(child(keyEl, 'mode')).toLowerCase();
            if (Number.isFinite(fifths) && Math.abs(fifths) <= 7) {
              const mode = modeText === 'minor' ? 'minor' : 'major';
              const reliable = modeText === '' || modeText === 'major' || modeText === 'minor';
              if (!header.key) {
                header.key = { fifths: Math.round(fifths), mode, reliable };
                if (!reliable) {
                  issues.add({
                    code: 'key-mode',
                    severity: 'info',
                    message: tr('Il modo "{0}" non è maggiore o minore: i gradi della scala non sono disponibili.', modeText),
                  });
                }
              } else if (header.key.fifths !== Math.round(fifths) && index === 0) {
                header.key.reliable = false;
                issues.add({
                  code: 'key-change',
                  severity: 'warning',
                  message:
                    tr('Il brano cambia tonalità: lo spartito mostra l\'armatura iniziale con le alterazioni scritte nota per nota, e i gradi della scala non sono disponibili.'),
                  measures: [measureNo],
                });
              }
            } else {
              issues.add({
                code: 'key-nonstandard',
                severity: 'info',
                message: tr('Armatura di chiave non standard: vengono usati i nomi delle note.'),
              });
            }
          }
          const timeEl = child(el, 'time');
          if (timeEl) {
            const beats = num(child(timeEl, 'beats'));
            const beatType = num(child(timeEl, 'beat-type'));
            if (Number.isFinite(beats) && Number.isFinite(beatType) && beats > 0 && beatType > 0) {
              timeSig = { beats, beatType };
              if (pos < EPS) raw.timeSig = timeSig;
            } else {
              issues.add({
                code: 'time-nonstandard',
                severity: 'warning',
                message: tr('Indicazione di tempo non standard: viene mantenuto il metro precedente.'),
                measures: [measureNo],
              });
            }
          }
          for (const clefEl of children(el, 'clef')) {
            const staffNo = parseInt(clefEl.getAttribute('number') ?? '1', 10) || 1;
            const sign = text(child(clefEl, 'sign')).toUpperCase();
            const clef = sign === 'F' ? 'bass' : 'treble';
            if (!part.clefs.has(staffNo)) {
              part.clefs.set(staffNo, clef);
              if (sign !== 'F' && sign !== 'G') {
                issues.add({
                  code: 'clef-other',
                  severity: 'warning',
                  message: tr('Chiave "{0}" non supportata: lo spartito usa la chiave di violino.', sign || '?'),
                });
              }
            } else if (part.clefs.get(staffNo) !== clef) {
              issues.add({
                code: 'clef-change',
                severity: 'info',
                message: tr('Il brano cambia chiave durante l\'esecuzione: lo spartito mantiene la chiave iniziale.'),
                measures: [measureNo],
              });
            }
          }
          if (child(el, 'transpose')) {
            issues.add({
              code: 'transposing-part',
              severity: 'warning',
              message: tr('La parte è scritta per uno strumento traspositore: vengono usate le altezze scritte.'),
            });
          }
          break;
        }
        case 'note': {
          if (child(el, 'grace')) {
            issues.add({
              code: 'grace-notes',
              severity: 'info',
              message: tr('Le acciaccature e gli abbellimenti non sono mostrati né valutati.'),
              measures: [measureNo],
            });
            break;
          }
          if (child(el, 'cue')) break;
          const duration = num(child(el, 'duration'), 0) / divisions;
          const isChord = !!child(el, 'chord');
          const onset = isChord ? lastOnset : pos;
          if (!isChord) {
            lastOnset = pos;
            pos += duration;
            extent = Math.max(extent, pos);
          }
          const restEl = child(el, 'rest');
          const pitchEl = child(el, 'pitch');
          if (!restEl && !pitchEl) {
            issues.add({
              code: 'unpitched',
              severity: 'warning',
              message: tr('Le note senza altezza (percussioni) sono ignorate.'),
              measures: [measureNo],
            });
            break;
          }
          let pitch: Pitch | undefined;
          if (pitchEl) {
            const step = text(child(pitchEl, 'step')).toUpperCase() as Step;
            const octave = num(child(pitchEl, 'octave'));
            const alterRaw = num(child(pitchEl, 'alter'), 0);
            if (!STEPS.includes(step) || !Number.isFinite(octave)) {
              issues.add({
                code: 'bad-pitch',
                severity: 'warning',
                message: tr('Alcune note hanno un\'altezza non valida e sono state ignorate.'),
                measures: [measureNo],
              });
              break;
            }
            if (!Number.isInteger(alterRaw)) {
              issues.add({
                code: 'microtones',
                severity: 'warning',
                message: tr('Le alterazioni microtonali sono arrotondate al semitono più vicino.'),
                measures: [measureNo],
              });
            }
            pitch = { step, alter: Math.max(-2, Math.min(2, Math.round(alterRaw))), octave: Math.round(octave) };
          }
          const tieTypes = [
            ...children(el, 'tie').map((t) => t.getAttribute('type')),
            ...children(el, 'notations').flatMap((n) => children(n, 'tied').map((t) => t.getAttribute('type'))),
          ];
          const typeText = text(child(el, 'type')) as NoteType;
          const tm = child(el, 'time-modification');
          let tuplet: RawNote['tuplet'];
          if (tm) {
            const actual = num(child(tm, 'actual-notes'));
            const normal = num(child(tm, 'normal-notes'));
            if (actual > 0 && normal > 0) tuplet = { actual, normal };
            issues.add({
              code: 'tuplets',
              severity: 'info',
              message: tr('Il brano contiene gruppi irregolari (es. terzine): sono valutati correttamente, ma la loro grafia sullo spartito può risultare semplificata.'),
            });
          }
          let fingering: number | undefined;
          let staccato = false;
          let slurStart = false;
          let slurStop = false;
          for (const notations of children(el, 'notations')) {
            for (const technical of children(notations, 'technical')) {
              const f = parseInt(text(child(technical, 'fingering')), 10);
              if (f >= 1 && f <= 5) fingering = f;
            }
            for (const articulations of children(notations, 'articulations')) {
              if (child(articulations, 'staccato') || child(articulations, 'staccatissimo')) staccato = true;
            }
            // Un solo livello di archi: quelli annidati (number 2, 3…) non vengono riportati.
            for (const slur of children(notations, 'slur')) {
              if ((slur.getAttribute('number') ?? '1') !== '1') continue;
              const kind = slur.getAttribute('type');
              if (kind === 'start') slurStart = true;
              else if (kind === 'stop') slurStop = true;
            }
          }
          part.notes.push({
            partIndex: index,
            measureIndex,
            localStaff: Math.max(1, Math.round(num(child(el, 'staff'), 1))),
            voice: Math.max(1, Math.round(num(child(el, 'voice'), 1))),
            rel: onset,
            duration,
            rest: !!restEl,
            pitch: restEl ? undefined : pitch,
            tieStart: !restEl && tieTypes.includes('start'),
            tieStop: !restEl && tieTypes.includes('stop'),
            type: NOTE_TYPES.includes(typeText) ? typeText : undefined,
            dots: children(el, 'dot').length,
            fingering,
            tuplet,
            staccato: !restEl && staccato,
            slurStart: !restEl && slurStart,
            slurStop: !restEl && slurStop,
          });
          break;
        }
        case 'backup':
          pos = Math.max(0, pos - num(child(el, 'duration'), 0) / divisions);
          break;
        case 'forward':
          pos += num(child(el, 'duration'), 0) / divisions;
          extent = Math.max(extent, pos);
          break;
        case 'barline': {
          const repeat = child(el, 'repeat');
          if (repeat) {
            if (repeat.getAttribute('direction') === 'forward') raw.mark.repeatStart = true;
            else raw.mark.repeatEnd = Math.max(2, parseInt(repeat.getAttribute('times') ?? '2', 10) || 2);
          }
          const ending = child(el, 'ending');
          if (ending) {
            const numbers = (ending.getAttribute('number') ?? '')
              .split(/[^0-9]+/)
              .filter((x) => x.length > 0)
              .map(Number);
            const type = ending.getAttribute('type');
            if (numbers.length > 0) {
              raw.mark.ending = numbers;
              if (type === 'start') raw.mark.endingOpen = true;
              else if (type === 'stop' || type === 'discontinue') raw.mark.endingClose = type;
            }
          }
          break;
        }
        case 'direction': {
          readTempo(el, header, issues, measureNo, index);
          const types = children(el, 'direction-type');
          const words = types
            .flatMap((dt) => children(dt, 'words'))
            .map((w) => text(w))
            .join(' ');
          const sound = child(el, 'sound');
          const has = (a: string) => !!sound && sound.hasAttribute(a);
          const signs = types.some((dt) => child(dt, 'segno') || child(dt, 'coda'));
          if (signs || ['dalsegno', 'segno', 'coda', 'tocoda'].some(has) || /\b(d\.?\s?s\.?|dal segno|al coda|to coda|coda)\b/i.test(words)) {
            raw.jump = true;
          } else {
            if (has('dacapo') || /\b(d\.?\s?c\.?|da capo)\b/i.test(words)) raw.mark.dacapo = true;
            if (has('fine') || /^\s*fine\s*$/i.test(words)) raw.mark.fine = true;
          }
          for (const dt of types) {
            const dyn = child(dt, 'dynamics');
            const level = dyn && childElements(dyn).map((d) => d.tagName as DynamicLevel).find((d) => DYNAMIC_LEVELS.includes(d));
            if (level) raw.dynamics.push({ rel: pos, level });
            const wedge = child(dt, 'wedge')?.getAttribute('type');
            if (wedge === 'crescendo' || wedge === 'diminuendo' || wedge === 'stop') raw.wedges.push({ rel: pos, type: wedge });
          }
          break;
        }
        case 'sound':
          readTempo(el, header, issues, measureNo, index);
          break;
        default:
          break;
      }
    }
    raw.extent = extent;
    part.measures.push(raw);
  });
  return part;
}

function readTempo(
  el: Element,
  header: { tempo?: number },
  issues: IssueBag,
  measureNo: number,
  partIndex: number,
): void {
  let bpm: number | undefined;
  const sound = el.tagName === 'sound' ? el : child(el, 'sound');
  const t = sound ? parseFloat(sound.getAttribute('tempo') ?? '') : NaN;
  if (Number.isFinite(t) && t > 0) bpm = t;
  if (bpm === undefined && el.tagName === 'direction') {
    for (const dt of children(el, 'direction-type')) {
      const metro = child(dt, 'metronome');
      if (!metro) continue;
      const perMinute = parseFloat(text(child(metro, 'per-minute')));
      const unit = text(child(metro, 'beat-unit'));
      const dotted = !!child(metro, 'beat-unit-dot');
      const unitBeats: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };
      if (Number.isFinite(perMinute) && unitBeats[unit]) {
        bpm = perMinute * unitBeats[unit] * (dotted ? 1.5 : 1);
      }
    }
  }
  if (bpm === undefined) return;
  if (header.tempo === undefined) header.tempo = bpm;
  else if (partIndex === 0 && Math.abs(header.tempo - bpm) > 0.5) {
    issues.add({
      code: 'tempo-change',
      severity: 'info',
      message: tr('Il brano cambia velocità durante l\'esecuzione: nella pratica viene usato un unico tempo, che scegli tu.'),
      measures: [measureNo],
    });
  }
}

/**
 * Collega le legature di valore: la nota di arrivo non è un nuovo attacco e la sua
 * durata viene sommata a quella della nota di partenza.
 */
function resolveTies(notes: ScoreNote[], issues: IssueBag, measures: Measure[]): void {
  // Per ogni altezza e pentagramma: nota (radice della catena) che termina a un dato istante.
  const open = new Map<string, { root: ScoreNote; end: number }>();
  const key = (n: ScoreNote) => `${n.staff}:${n.midi}`;
  for (const n of notes) {
    if (n.rest || n.midi === undefined) continue;
    const k = key(n);
    const pending = open.get(k);
    if (n.tieStop) {
      if (pending && Math.abs(pending.end - n.onset) < 1e-4) {
        pending.root.soundingDuration = snap(pending.root.soundingDuration + n.duration);
        if (n.tieStart) pending.end = snap(n.onset + n.duration);
        else open.delete(k);
        continue;
      }
      // Legatura senza nota di partenza: la tratto come un attacco normale.
      n.tieStop = false;
      issues.add({
        code: 'orphan-tie',
        severity: 'warning',
        message: tr('Alcune legature di valore non hanno una nota di partenza corrispondente: quelle note sono trattate come attacchi normali.'),
        measures: [measures[n.measureIndex]?.number ?? n.measureIndex + 1],
      });
    }
    if (n.tieStart) open.set(k, { root: n, end: snap(n.onset + n.duration) });
    else open.delete(k);
  }
  // Legature rimaste aperte: nessun effetto sulla valutazione.
  for (const n of notes) {
    if (!n.tieStart || n.rest) continue;
    const end = snap(n.onset + n.duration);
    const hasContinuation = notes.some(
      (o) => o.tieStop && o.midi === n.midi && o.staff === n.staff && Math.abs(o.onset - end) < 1e-4,
    );
    if (!hasContinuation) n.tieStart = false;
  }
}
