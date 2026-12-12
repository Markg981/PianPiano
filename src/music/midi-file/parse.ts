import { IMPORT_LIMITS } from '../../config';
import type { Hand, KeyInfo, Measure, Score, ScoreIssue, ScoreNote, StaffInfo } from '../model';
import { snap } from '../model';
import { ImportError } from '../musicxml/parse';
import { spellMidi } from '../pitch';

/**
 * Lettura di Standard MIDI File (.mid) per la pratica con la tastiera guidata.
 *
 * Un file MIDI contiene eventi, non notazione: non ci sono voci, legature, pause scritte
 * né indicazione delle mani. Per questo dai file MIDI non si ricava uno spartito: si
 * sceglie quali tracce suonare e con quale mano, e ci si esercita con i tasti illuminati.
 */

export interface MidiTrackNote {
  midi: number;
  startTick: number;
  endTick: number;
  channel: number;
}

export interface MidiTrackInfo {
  /** Indice stabile della "traccia scegliibile" (traccia del file × canale). */
  index: number;
  name: string;
  channel: number;
  notes: MidiTrackNote[];
  low: number;
  high: number;
  averagePitch: number;
}

export interface ParsedMidi {
  format: number;
  ppq: number;
  tracks: MidiTrackInfo[];
  tempoBpm: number;
  tempoChanges: number;
  timeSig: { beats: number; beatType: number };
  timeSigChanges: number;
  key: { fifths: number; mode: 'major' | 'minor' } | null;
  /** Numero di note su canale 10 (percussioni), escluse. */
  percussionNotes: number;
  totalTicks: number;
}

class Reader {
  pos = 0;
  constructor(readonly bytes: Uint8Array, readonly end: number = bytes.length) {}

  get eof(): boolean {
    return this.pos >= this.end;
  }

  u8(): number {
    if (this.pos >= this.end) throw new ImportError('invalid-midi', 'Il file MIDI è troncato o danneggiato.');
    return this.bytes[this.pos++];
  }

  u16(): number {
    return (this.u8() << 8) | this.u8();
  }

  u32(): number {
    return ((this.u8() << 24) | (this.u8() << 16) | (this.u8() << 8) | this.u8()) >>> 0;
  }

  varlen(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.u8();
      value = (value << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) return value;
    }
    throw new ImportError('invalid-midi', 'Il file MIDI contiene una durata non valida.');
  }

  skip(n: number): void {
    if (this.pos + n > this.end) throw new ImportError('invalid-midi', 'Il file MIDI è troncato o danneggiato.');
    this.pos += n;
  }

  tag(): string {
    return String.fromCharCode(this.u8(), this.u8(), this.u8(), this.u8());
  }
}

export function parseMidiFile(bytes: Uint8Array): ParsedMidi {
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) {
    throw new ImportError('too-large', 'Il file è troppo grande per essere importato (massimo 2 MB).');
  }
  if (bytes.length < 14 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'MThd') {
    throw new ImportError('invalid-midi', 'Il file non è un file MIDI standard (manca l’intestazione MThd).');
  }
  const r = new Reader(bytes);
  r.tag();
  const headerLen = r.u32();
  if (headerLen < 6) throw new ImportError('invalid-midi', 'Intestazione MIDI non valida.');
  const format = r.u16();
  const trackCount = r.u16();
  const division = r.u16();
  r.skip(headerLen - 6);
  if (format > 2) throw new ImportError('invalid-midi', `Formato MIDI ${format} non riconosciuto.`);
  if (format === 2) {
    throw new ImportError('invalid-midi', 'I file MIDI di formato 2 (sequenze indipendenti) non sono supportati.');
  }
  if (division & 0x8000) {
    throw new ImportError('invalid-midi', 'I file MIDI con divisione del tempo SMPTE non sono supportati.');
  }
  const ppq = division;
  if (ppq <= 0) throw new ImportError('invalid-midi', 'Il file MIDI ha una risoluzione non valida.');

  const tracks: MidiTrackInfo[] = [];
  const tempos: Array<{ tick: number; bpm: number }> = [];
  const timeSigs: Array<{ tick: number; beats: number; beatType: number }> = [];
  let key: ParsedMidi['key'] = null;
  let percussionNotes = 0;
  let totalNotes = 0;
  let totalTicks = 0;

  for (let t = 0; t < trackCount && !r.eof; t++) {
    const tag = r.tag();
    const len = r.u32();
    if (tag !== 'MTrk') {
      r.skip(len);
      continue;
    }
    const tr = new Reader(bytes, Math.min(bytes.length, r.pos + len));
    tr.pos = r.pos;
    r.skip(Math.min(len, bytes.length - r.pos));

    let tick = 0;
    let running = 0;
    let name = '';
    const open = new Map<number, number[]>(); // chiave canale*128+nota → tick di inizio
    const byChannel = new Map<number, MidiTrackNote[]>();

    const closeNote = (channel: number, midi: number, endTick: number) => {
      const stack = open.get(channel * 128 + midi);
      const startTick = stack?.shift();
      if (startTick === undefined) return;
      if (channel === 9) {
        percussionNotes++;
        return;
      }
      let list = byChannel.get(channel);
      if (!list) byChannel.set(channel, (list = []));
      list.push({ midi, startTick, endTick: Math.max(endTick, startTick + 1), channel: channel + 1 });
      totalNotes++;
      if (totalNotes > IMPORT_LIMITS.maxNotes) {
        throw new ImportError('too-complex', `Il file contiene più di ${IMPORT_LIMITS.maxNotes} note: è troppo complesso per l’importazione.`);
      }
    };

    while (!tr.eof) {
      tick += tr.varlen();
      let status = tr.u8();
      if (status < 0x80) {
        if (running === 0) throw new ImportError('invalid-midi', 'Il file MIDI contiene dati fuori sequenza.');
        tr.pos--;
        status = running;
      } else if (status < 0xf0) {
        running = status;
      }

      if (status === 0xff) {
        const type = tr.u8();
        const len2 = tr.varlen();
        const start = tr.pos;
        tr.skip(len2);
        if (type === 0x03 && !name) {
          name = decodeText(bytes.subarray(start, start + len2));
        } else if (type === 0x51 && len2 === 3) {
          const us = (bytes[start] << 16) | (bytes[start + 1] << 8) | bytes[start + 2];
          if (us > 0) tempos.push({ tick, bpm: 60000000 / us });
        } else if (type === 0x58 && len2 >= 2) {
          timeSigs.push({ tick, beats: bytes[start], beatType: Math.pow(2, bytes[start + 1]) });
        } else if (type === 0x59 && len2 >= 2 && key === null) {
          const sf = bytes[start] > 127 ? bytes[start] - 256 : bytes[start];
          if (sf >= -7 && sf <= 7) key = { fifths: sf, mode: bytes[start + 1] === 1 ? 'minor' : 'major' };
        } else if (type === 0x2f) {
          break;
        }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        tr.skip(tr.varlen());
        continue;
      }
      if (status >= 0xf0) {
        throw new ImportError('invalid-midi', 'Il file MIDI contiene un evento non valido.');
      }

      const kind = status & 0xf0;
      const channel = status & 0x0f;
      const d1 = tr.u8();
      const d2 = kind === 0xc0 || kind === 0xd0 ? 0 : tr.u8();
      if (kind === 0x90 && d2 > 0) {
        const k = channel * 128 + d1;
        const stack = open.get(k);
        if (stack) stack.push(tick);
        else open.set(k, [tick]);
      } else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
        closeNote(channel, d1, tick);
      }
    }
    // Note rimaste aperte a fine traccia: si chiudono lì.
    for (const [k, stack] of open) {
      while (stack.length > 0) closeNote(Math.floor(k / 128), k % 128, tick);
    }
    totalTicks = Math.max(totalTicks, tick);

    const channels = [...byChannel.keys()].sort((a, b) => a - b);
    for (const channel of channels) {
      const notes = byChannel.get(channel)!;
      notes.sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);
      let low = 127;
      let high = 0;
      let sum = 0;
      for (const n of notes) {
        low = Math.min(low, n.midi);
        high = Math.max(high, n.midi);
        sum += n.midi;
      }
      const base = name || `Traccia ${t + 1}`;
      tracks.push({
        index: tracks.length,
        name: channels.length > 1 ? `${base} (canale ${channel + 1})` : base,
        channel: channel + 1,
        notes,
        low,
        high,
        averagePitch: sum / notes.length,
      });
    }
  }

  if (tracks.length === 0) {
    throw new ImportError(
      'no-notes',
      percussionNotes > 0
        ? 'Il file MIDI contiene solo percussioni: non ci sono note da suonare sulla tastiera.'
        : 'Il file MIDI non contiene note.',
    );
  }

  tempos.sort((a, b) => a.tick - b.tick);
  timeSigs.sort((a, b) => a.tick - b.tick);
  const firstTempo = tempos[0]?.bpm ?? 120;
  const firstSig = timeSigs[0] ?? { beats: 4, beatType: 4 };
  const distinctTempos = new Set(tempos.map((t) => Math.round(t.bpm)));
  const distinctSigs = new Set(timeSigs.map((s) => `${s.beats}/${s.beatType}`));

  return {
    format,
    ppq,
    tracks,
    tempoBpm: Math.max(20, Math.min(300, Math.round(firstTempo))),
    tempoChanges: Math.max(0, distinctTempos.size - 1),
    timeSig: { beats: firstSig.beats || 4, beatType: firstSig.beatType || 4 },
    timeSigChanges: Math.max(0, distinctSigs.size - 1),
    key,
    percussionNotes,
    totalTicks,
  };
}

function decodeText(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b >= 32 && b < 127 ? String.fromCharCode(b) : b >= 160 ? String.fromCharCode(b) : '';
  return out.trim().slice(0, 60);
}

/** Griglia di quantizzazione: 1/24 di semiminima (terzine e sedicesimi cadono esatti). */
const GRID = 24;

function quantize(beats: number): number {
  return snap(Math.round(beats * GRID) / GRID);
}

/**
 * Converte le tracce scelte in un brano praticabile con la tastiera guidata.
 * `assignment` associa l'indice della traccia alla mano: la scelta è dell'utente.
 */
export function midiToScore(parsed: ParsedMidi, assignment: Record<number, Hand>, title: string): Score {
  const chosen = parsed.tracks.filter((t) => assignment[t.index] !== undefined);
  if (chosen.length === 0) throw new ImportError('no-notes', 'Scegli almeno una traccia da suonare.');
  if (chosen.length > IMPORT_LIMITS.maxMidiTracks) {
    throw new ImportError('too-complex', `Puoi scegliere al massimo ${IMPORT_LIMITS.maxMidiTracks} tracce (una per mano).`);
  }
  const hands = new Set(chosen.map((t) => assignment[t.index]));
  if (hands.size !== chosen.length) {
    throw new ImportError('too-complex', 'Assegna una mano diversa a ciascuna traccia scelta.');
  }

  const both = hands.size === 2;
  const staves: StaffInfo[] = both
    ? [
        { partIndex: 0, staff: 1, clef: 'treble', hand: 'R', handSource: 'user' },
        { partIndex: 0, staff: 2, clef: 'bass', hand: 'L', handSource: 'user' },
      ]
    : [
        {
          partIndex: 0,
          staff: 1,
          clef: hands.has('R') ? 'treble' : 'bass',
          hand: hands.has('R') ? 'R' : 'L',
          handSource: 'user',
        },
      ];
  const staffOf = (hand: Hand) => (both ? (hand === 'R' ? 1 : 2) : 1);

  const key: KeyInfo = parsed.key
    ? { fifths: parsed.key.fifths, mode: parsed.key.mode, reliable: true }
    : { fifths: 0, mode: 'major', reliable: false };
  const preferFlats = key.fifths < 0;

  const measureLength = snap((parsed.timeSig.beats * 4) / parsed.timeSig.beatType);
  const raw: Array<{ onset: number; duration: number; midi: number; staff: number; id: string }> = [];
  let lastEnd = 0;
  for (const track of chosen) {
    const staff = staffOf(assignment[track.index]);
    track.notes.forEach((n, i) => {
      const onset = quantize(n.startTick / parsed.ppq);
      const end = Math.max(onset + 1 / GRID, quantize(n.endTick / parsed.ppq));
      raw.push({ onset, duration: snap(end - onset), midi: n.midi, staff, id: `m${track.index}-${i}` });
      lastEnd = Math.max(lastEnd, end);
    });
  }
  raw.sort((a, b) => a.onset - b.onset || a.staff - b.staff || a.midi - b.midi);

  const measureCount = Math.max(1, Math.ceil((lastEnd - 1e-6) / measureLength));
  if (measureCount > IMPORT_LIMITS.maxMeasures) {
    throw new ImportError('too-complex', `Il brano supera le ${IMPORT_LIMITS.maxMeasures} battute: è troppo lungo per l’importazione.`);
  }
  const measures: Measure[] = [];
  for (let i = 0; i < measureCount; i++) {
    measures.push({ index: i, number: i + 1, start: snap(i * measureLength), length: measureLength, timeSig: { ...parsed.timeSig } });
  }

  const notes: ScoreNote[] = raw.map((n) => ({
    id: n.id,
    partIndex: 0,
    measureIndex: Math.min(measureCount - 1, Math.floor((n.onset + 1e-6) / measureLength)),
    staff: n.staff,
    voice: 1,
    onset: n.onset,
    duration: n.duration,
    rest: false,
    midi: n.midi,
    pitch: spellMidi(n.midi, preferFlats),
    tieStop: false,
    tieStart: false,
    soundingDuration: n.duration,
    dots: 0,
  }));

  const issues: ScoreIssue[] = [
    {
      code: 'midi-keys-only',
      severity: 'info',
      message:
        'Da un file MIDI non si ricava uno spartito affidabile: per questo brano è disponibile solo la guida con i tasti.',
    },
    {
      code: 'midi-quantized',
      severity: 'info',
      message: 'Gli attacchi sono stati allineati a una griglia di 1/24 di battito; le pause non sono indicate.',
    },
  ];
  if (parsed.tempoChanges > 0) {
    issues.push({
      code: 'tempo-change',
      severity: 'warning',
      message: 'Il file contiene cambi di tempo: viene usato solo il tempo iniziale.',
    });
  }
  if (parsed.timeSigChanges > 0) {
    issues.push({
      code: 'time-change',
      severity: 'warning',
      message: 'Il file contiene cambi di metro: le battute sono calcolate con il metro iniziale e possono non coincidere con l’originale.',
    });
  }
  if (parsed.percussionNotes > 0) {
    issues.push({ code: 'unpitched', severity: 'info', message: 'Le percussioni (canale 10) sono state ignorate.' });
  }
  if (!parsed.key) {
    issues.push({
      code: 'no-key',
      severity: 'info',
      message: 'Il file non indica la tonalità: le etichette con i gradi non sono disponibili, si usano i nomi delle note.',
    });
  }

  return {
    title,
    tempoBpm: parsed.tempoBpm,
    key,
    measures,
    notes,
    staves,
    totalBeats: snap(measureCount * measureLength),
    issues,
    origin: 'midi',
    transposedBy: 0,
  };
}
