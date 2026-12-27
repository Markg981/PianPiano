import { describe, expect, it } from 'vitest';
import { IMPORT_LIMITS } from '../src/config';
import {
  ACCEPTED_EXTENSIONS,
  decodeXml,
  detectFormat,
  importErrorMessage,
  importFromBytes,
  suggestHands,
  titleFromFileName,
} from '../src/music/import';
import { midiToScore, parseMidiFile } from '../src/music/midi-file/parse';
import { ImportError, type ImportErrorCode } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { buildSteps } from '../src/music/timeline';
import { deflateRawSync } from 'node:zlib';
import { difficultyOf } from '../src/music/difficulty';
import { openFile } from '../src/music/import';
import { VERSIONS } from '../src/music/simplify';
import { INVALID_XML, NO_NOTES, NOT_MUSICXML, testPiece, TIMEWISE, WITH_REPEAT } from './fixtures';

// --- Costruzione di file MIDI standard in memoria -------------------------------------------

function varlen(value: number): number[] {
  const out = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}

const u16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];
const u32 = (v: number) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Un evento: delta in tick seguito dai byte dell'evento. */
type Ev = [delta: number, ...bytes: number[]];

const END: Ev = [0, 0xff, 0x2f, 0x00];
const tempo = (bpm: number, delta = 0): Ev => {
  const us = Math.round(60000000 / bpm);
  return [delta, 0xff, 0x51, 0x03, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff];
};
const timeSig = (beats: number, beatTypePow: number, delta = 0): Ev => [delta, 0xff, 0x58, 0x04, beats, beatTypePow, 24, 8];
const keySig = (fifths: number, minor = false): Ev => [0, 0xff, 0x59, 0x02, fifths & 0xff, minor ? 1 : 0];
const trackName = (name: string): Ev => [0, 0xff, 0x03, name.length, ...ascii(name)];
const on = (delta: number, midi: number, channel = 0, velocity = 80): Ev => [delta, 0x90 | channel, midi, velocity];
const off = (delta: number, midi: number, channel = 0): Ev => [delta, 0x80 | channel, midi, 0];

function track(events: Ev[]): number[] {
  const body = events.flatMap(([delta, ...bytes]) => [...varlen(delta), ...bytes]);
  return [...ascii('MTrk'), ...u32(body.length), ...body];
}

function smf(tracks: number[][], opts: { format?: number; division?: number } = {}): Uint8Array {
  const format = opts.format ?? (tracks.length > 1 ? 1 : 0);
  return new Uint8Array([
    ...ascii('MThd'),
    ...u32(6),
    ...u16(format),
    ...u16(tracks.length),
    ...u16(opts.division ?? 480),
    ...tracks.flat(),
  ]);
}

/** Do–Mi–Sol a semiminime alla destra, Do basso lungo alla sinistra. */
function twoHandFile(): Uint8Array {
  return smf([
    track([tempo(90), timeSig(3, 2), keySig(-1), END]),
    track([trackName('Melodia'), on(0, 60), off(480, 60), on(0, 64), off(480, 64), on(0, 67), off(480, 67), END]),
    track([trackName('Basso'), on(0, 48), off(1440, 48), END]),
  ]);
}

function expectImportError(run: () => unknown, code: ImportErrorCode): ImportError {
  let caught: unknown;
  try {
    run();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(ImportError);
  const error = caught as ImportError;
  expect(error.code).toBe(code);
  expect(error.message.trim().length).toBeGreaterThan(0);
  return error;
}

// --- File MIDI ---------------------------------------------------------------------------------

describe('lettura di un file MIDI', () => {
  it('legge risoluzione, tempo, metro, tonalità e tracce', () => {
    const parsed = parseMidiFile(twoHandFile());
    expect(parsed.format).toBe(1);
    expect(parsed.ppq).toBe(480);
    expect(parsed.tempoBpm).toBe(90);
    expect(parsed.tempoChanges).toBe(0);
    expect(parsed.timeSig).toEqual({ beats: 3, beatType: 4 });
    expect(parsed.key).toEqual({ fifths: -1, mode: 'major' });
    expect(parsed.totalTicks).toBe(1440);
    expect(parsed.tracks.map((t) => t.name)).toEqual(['Melodia', 'Basso']);

    const [melody, bass] = parsed.tracks;
    expect(melody.index).toBe(0);
    expect(melody.channel).toBe(1);
    expect(melody.notes.map((n) => [n.midi, n.startTick, n.endTick])).toEqual([
      [60, 0, 480],
      [64, 480, 960],
      [67, 960, 1440],
    ]);
    expect([melody.low, melody.high]).toEqual([60, 67]);
    expect(melody.averagePitch).toBeCloseTo((60 + 64 + 67) / 3);
    expect([bass.low, bass.high]).toEqual([48, 48]);
  });

  it('usa i valori predefiniti quando tempo, metro e tonalità mancano', () => {
    const parsed = parseMidiFile(smf([track([on(0, 60), off(480, 60), END])]));
    expect(parsed.format).toBe(0);
    expect(parsed.tempoBpm).toBe(120);
    expect(parsed.timeSig).toEqual({ beats: 4, beatType: 4 });
    expect(parsed.key).toBeNull();
    expect(parsed.tracks[0].name).toBe('Traccia 1');
  });

  it('tratta Note On con velocity zero come rilascio e accetta il running status', () => {
    // Dopo il primo 0x90 i messaggi successivi omettono il byte di stato.
    const body = [0x00, 0x90, 60, 80, ...varlen(480), 60, 0, 0x00, 62, 80, ...varlen(480), 62, 0, 0x00, 0xff, 0x2f, 0x00];
    const bytes = new Uint8Array([...ascii('MThd'), ...u32(6), ...u16(0), ...u16(1), ...u16(480), ...ascii('MTrk'), ...u32(body.length), ...body]);
    const parsed = parseMidiFile(bytes);
    expect(parsed.tracks[0].notes.map((n) => [n.midi, n.startTick, n.endTick])).toEqual([
      [60, 0, 480],
      [62, 480, 960],
    ]);
  });

  it('una nota ribattuta genera due note distinte', () => {
    const parsed = parseMidiFile(smf([track([on(0, 60), off(240, 60), on(0, 60), off(240, 60), END])]));
    expect(parsed.tracks[0].notes.map((n) => n.startTick)).toEqual([0, 240]);
  });

  it('chiude a fine traccia le note rimaste aperte', () => {
    const parsed = parseMidiFile(smf([track([on(0, 60), [960, 0xff, 0x2f, 0x00]])]));
    expect(parsed.tracks[0].notes).toHaveLength(1);
    expect(parsed.tracks[0].notes[0].endTick).toBe(960);
  });

  it('separa per canale le note di una stessa traccia', () => {
    const parsed = parseMidiFile(smf([track([trackName('Piano'), on(0, 72, 0), on(0, 40, 1), off(480, 72, 0), off(0, 40, 1), END])]));
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks.map((t) => t.channel)).toEqual([1, 2]);
    expect(parsed.tracks.map((t) => t.index)).toEqual([0, 1]);
    expect(parsed.tracks[0].name).toContain('canale 1');
    expect(parsed.tracks[1].name).toContain('canale 2');
  });

  it('esclude le percussioni del canale 10 e le conta a parte', () => {
    const parsed = parseMidiFile(smf([track([on(0, 60, 0), on(0, 36, 9), off(480, 60, 0), off(0, 36, 9), END])]));
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.percussionNotes).toBe(1);
    expectImportError(() => parseMidiFile(smf([track([on(0, 36, 9), off(480, 36, 9), END])])), 'no-notes');
  });

  it('segnala i cambi di tempo e di metro', () => {
    const parsed = parseMidiFile(
      smf([track([tempo(100), timeSig(4, 2), on(0, 60), off(480, 60), tempo(60), timeSig(3, 2), on(0, 62), off(480, 62), END])]),
    );
    expect(parsed.tempoBpm).toBe(100);
    expect(parsed.tempoChanges).toBe(1);
    expect(parsed.timeSigChanges).toBe(1);
    const score = midiToScore(parsed, { 0: 'R' }, 'Cambi');
    expect(score.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['tempo-change', 'time-change']));
  });

  it('rifiuta file senza intestazione, troncati, di formato 2 o con tempo SMPTE', () => {
    expectImportError(() => parseMidiFile(new Uint8Array(ascii('RIFF0000WAVEfmt 0000'))), 'invalid-midi');
    expectImportError(() => parseMidiFile(new Uint8Array(ascii('MThd'))), 'invalid-midi');

    // La traccia dichiara 20 byte ma si interrompe a metà di un Note On.
    const cut = new Uint8Array([...ascii('MThd'), ...u32(6), ...u16(0), ...u16(1), ...u16(480), ...ascii('MTrk'), ...u32(20), 0x00, 0x90, 60]);
    expectImportError(() => parseMidiFile(cut), 'invalid-midi');

    const one = [track([on(0, 60), off(480, 60), END])];
    expectImportError(() => parseMidiFile(smf(one, { format: 2 })), 'invalid-midi');
    expectImportError(() => parseMidiFile(smf(one, { division: 0xe728 })), 'invalid-midi');
    expectImportError(() => parseMidiFile(smf([track([tempo(120), END])])), 'no-notes');
  });

  it('rifiuta un file con troppe note', () => {
    const events: Ev[] = [];
    for (let i = 0; i <= IMPORT_LIMITS.maxNotes; i++) events.push(on(0, 60), off(1, 60));
    events.push(END);
    expectImportError(() => parseMidiFile(smf([track(events)])), 'too-complex');
  });
});

describe('da MIDI a brano per la tastiera guidata', () => {
  it('crea due pentagrammi con le mani scelte dall’utente', () => {
    const parsed = parseMidiFile(twoHandFile());
    const score = midiToScore(parsed, { 0: 'R', 1: 'L' }, 'Valzer');
    expect(score.origin).toBe('midi');
    expect(score.title).toBe('Valzer');
    expect(score.tempoBpm).toBe(90);
    expect(score.key).toMatchObject({ fifths: -1, mode: 'major', reliable: true });
    expect(score.staves.map((s) => [s.staff, s.hand, s.handSource])).toEqual([
      [1, 'R', 'user'],
      [2, 'L', 'user'],
    ]);
    expect(score.measures).toHaveLength(1);
    expect(score.measures[0].length).toBe(3);
    expect(score.issues.map((i) => i.code)).toEqual(['midi-transcribed']);

    const steps = buildSteps(score);
    expect(steps.map((s) => [s.onset, s.midis])).toEqual([
      [0, [48, 60]],
      [1, [64]],
      [2, [67]],
    ]);
    expect(steps[0].hands).toEqual({ 48: 'L', 60: 'R' });
    expect(buildSteps(score, 'R').map((s) => s.midis)).toEqual([[60], [64], [67]]);
    expect(buildSteps(score, 'L').filter((s) => !s.isRest).map((s) => s.midis)).toEqual([[48]]);
  });

  it('con una sola traccia usa la mano indicata, anche se è la sinistra', () => {
    const parsed = parseMidiFile(twoHandFile());
    const score = midiToScore(parsed, { 1: 'L' }, 'Solo basso');
    expect(score.staves).toHaveLength(1);
    expect(score.staves[0]).toMatchObject({ hand: 'L', clef: 'bass', handSource: 'user' });
    expect(buildSteps(score).filter((s) => !s.isRest).map((s) => s.midis)).toEqual([[48]]);
  });

  it('allinea alla griglia gli attacchi leggermente fuori tempo', () => {
    const parsed = parseMidiFile(smf([track([on(3, 60), off(470, 60), on(11, 62), off(480, 62), END])]));
    const steps = buildSteps(midiToScore(parsed, { 0: 'R' }, 'Umano')).filter((s) => !s.isRest);
    expect(steps.map((s) => s.onset)).toEqual([0, 1]);
  });

  it('chiede di scegliere almeno una traccia e una mano diversa per ciascuna', () => {
    const parsed = parseMidiFile(twoHandFile());
    expectImportError(() => midiToScore(parsed, {}, 'Vuoto'), 'no-notes');
    expectImportError(() => midiToScore(parsed, { 0: 'R', 1: 'R' }, 'Doppia'), 'too-complex');
  });

  it('non accetta più tracce del limite', () => {
    const three = smf([
      track([on(0, 72), off(480, 72), END]),
      track([on(0, 60), off(480, 60), END]),
      track([on(0, 48), off(480, 48), END]),
    ]);
    const parsed = parseMidiFile(three);
    expect(parsed.tracks).toHaveLength(3);
    expectImportError(() => midiToScore(parsed, { 0: 'R', 1: 'L', 2: 'L' }, 'Tre'), 'too-complex');
  });

  it('propone le mani dall’altezza media, come proposta da confermare', () => {
    expect(suggestHands(parseMidiFile(twoHandFile()))).toEqual({ 0: 'R', 1: 'L' });
    const low = parseMidiFile(smf([track([on(0, 43), off(480, 43), END])]));
    expect(suggestHands(low)).toEqual({ 0: 'L' });
    const high = parseMidiFile(smf([track([on(0, 72), off(480, 72), END])]));
    expect(suggestHands(high)).toEqual({ 0: 'R' });

    // Con tre tracce si propongono solo la più acuta e la successiva.
    const three = parseMidiFile(
      smf([track([on(0, 48), off(480, 48), END]), track([on(0, 84), off(480, 84), END]), track([on(0, 60), off(480, 60), END])]),
    );
    expect(suggestHands(three)).toEqual({ 1: 'R', 2: 'L' });
  });
});

// --- Import da file dell'utente ----------------------------------------------------------------

describe('riconoscimento del formato', () => {
  const xmlBytes = new TextEncoder().encode(scoreToMusicXml(testPiece()));

  it('guarda prima il contenuto, poi l’estensione', () => {
    expect(detectFormat('brano.mid', twoHandFile())).toBe('midi');
    expect(detectFormat('rinominato.xml', twoHandFile())).toBe('midi');
    expect(detectFormat('brano.musicxml', xmlBytes)).toBe('musicxml');
    expect(detectFormat('brano.xml', xmlBytes)).toBe('musicxml');
    expect(detectFormat('senza-estensione', xmlBytes)).toBe('musicxml');
    expect(detectFormat('brano.mxl', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBe('mxl');
    expect(detectFormat('finto.musicxml', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBe('mxl');
    expect(detectFormat('spartito.pdf', new Uint8Array(ascii('%PDF-1.7')))).toBe('pdf');
    expect(detectFormat('foto.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image');
    expect(detectFormat('foto.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image');
    expect(detectFormat('dati.bin', new Uint8Array([1, 2, 3, 4]))).toBe('unknown');
  });

  it('il selettore di file propone solo i formati davvero supportati', () => {
    expect(ACCEPTED_EXTENSIONS.split(',')).toEqual(['.musicxml', '.mxl', '.xml', '.mid', '.midi']);
  });

  it('ricava il titolo dal nome del file', () => {
    expect(titleFromFileName('C:\\Musica\\inno_alla_gioia.musicxml')).toBe('inno alla gioia');
    expect(titleFromFileName('cartella/Fra Martino.mid')).toBe('Fra Martino');
    expect(titleFromFileName('.xml')).toBe('Brano importato');
  });

  it('decodifica UTF-8 con BOM e UTF-16', () => {
    const text = '<?xml version="1.0"?><a>città</a>';
    const utf8 = new TextEncoder().encode(text);
    expect(decodeXml(utf8)).toBe(text);
    expect(decodeXml(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toBe(text);

    const le = new Uint8Array(2 + text.length * 2);
    const be = new Uint8Array(2 + text.length * 2);
    le.set([0xff, 0xfe]);
    be.set([0xfe, 0xff]);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      le.set([code & 0xff, code >> 8], 2 + i * 2);
      be.set([code >> 8, code & 0xff], 2 + i * 2);
    }
    expect(decodeXml(le)).toBe(text);
    expect(decodeXml(be)).toBe(text);
  });
});

describe('import di un file', () => {
  const xml = scoreToMusicXml(testPiece());
  const encode = (text: string) => new TextEncoder().encode(text);

  it('importa un MusicXML e conserva gli eventi attesi', () => {
    const outcome = importFromBytes('Brano di prova.musicxml', encode(xml));
    expect(outcome.kind).toBe('musicxml');
    if (outcome.kind !== 'musicxml') return;
    expect(outcome.title).toBe('Brano di prova');
    expect(outcome.score.origin).toBe('musicxml');
    expect(buildSteps(outcome.score).map((s) => [s.onset, s.midis])).toEqual(buildSteps(testPiece()).map((s) => [s.onset, s.midis]));
  });

  it('importa un MusicXML salvato in UTF-16', () => {
    const bytes = new Uint8Array(2 + xml.length * 2);
    bytes.set([0xff, 0xfe]);
    for (let i = 0; i < xml.length; i++) bytes.set([xml.charCodeAt(i) & 0xff, xml.charCodeAt(i) >> 8], 2 + i * 2);
    const outcome = importFromBytes('utf16.xml', bytes);
    expect(outcome.kind).toBe('musicxml');
  });

  it('importa un MIDI proponendo le tracce e dichiara che lo spartito è trascritto', () => {
    const outcome = importFromBytes('valzer_lento.mid', twoHandFile());
    expect(outcome.kind).toBe('midi');
    if (outcome.kind !== 'midi') return;
    expect(outcome.title).toBe('valzer lento');
    expect(outcome.parsed.tracks).toHaveLength(2);
    expect(outcome.suggested).toEqual({ 0: 'R', 1: 'L' });
    const score = midiToScore(outcome.parsed, outcome.suggested, outcome.title);
    expect(score.issues.some((i) => i.code === 'midi-transcribed')).toBe(true);
  });

  it('esegue i ritornelli nell\'ordine reale, senza chiedere conferme', () => {
    const outcome = importFromBytes('ritornello.musicxml', encode(WITH_REPEAT));
    expect(outcome.kind).toBe('musicxml');
    if (outcome.kind !== 'musicxml') return;
    expect(outcome.score.issues.filter((i) => i.severity === 'sequence')).toEqual([]);
    expect(outcome.score.issues.map((i) => i.code)).toContain('repeats-unfolded');
    expect(outcome.score.measures).toHaveLength(4);
  });

  it('rifiuta file vuoti, troppo grandi o di formato non supportato con un messaggio utile', () => {
    expectImportError(() => importFromBytes('vuoto.musicxml', new Uint8Array(0)), 'unsupported-format');
    expectImportError(() => importFromBytes('enorme.musicxml', new Uint8Array(IMPORT_LIMITS.maxFileBytes + 1)), 'too-large');

    const mxl = expectImportError(() => importFromBytes('brano.mxl', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])), 'compressed-mxl');
    expect(mxl.message).toContain('.musicxml');

    const pdf = expectImportError(() => importFromBytes('spartito.pdf', encode('%PDF-1.7 ...')), 'unsupported-format');
    expect(pdf.message).toContain('OMR');
    const photo = expectImportError(() => importFromBytes('foto.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'unsupported-format');
    expect(photo.message).toContain('OMR');
    const unknown = expectImportError(() => importFromBytes('dati.bin', new Uint8Array([1, 2, 3, 4])), 'unsupported-format');
    expect(unknown.message).toContain('MusicXML');
  });

  it('rifiuta XML danneggiato, non MusicXML, timewise o senza note', () => {
    expectImportError(() => importFromBytes('rotto.musicxml', encode(INVALID_XML)), 'invalid-xml');
    expectImportError(() => importFromBytes('pagina.xml', encode(NOT_MUSICXML)), 'not-musicxml');
    expectImportError(() => importFromBytes('timewise.musicxml', encode(TIMEWISE)), 'timewise');
    expectImportError(() => importFromBytes('vuoto.musicxml', encode(NO_NOTES)), 'no-notes');
  });

  it('rifiuta un MIDI danneggiato anche se l’estensione è giusta', () => {
    const cut = twoHandFile().subarray(0, 30);
    expectImportError(() => importFromBytes('rotto.mid', cut), 'invalid-midi');
  });

  it('traduce qualunque errore in un messaggio leggibile', () => {
    expect(importErrorMessage(new ImportError('too-large', 'Messaggio preciso.'))).toBe('Messaggio preciso.');
    expect(importErrorMessage(new TypeError('x is undefined'))).toContain('MusicXML');
    expect(importErrorMessage('boh')).not.toContain('undefined');
  });
});

/** ZIP minimo: basta l'indice in fondo, senza checksum. */
function zip(files: Array<{ name: string; data: Uint8Array; store?: boolean; flags?: number }>): Uint8Array {
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const body = f.store ? f.data : new Uint8Array(deflateRawSync(f.data));
    const name = new TextEncoder().encode(f.name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(8, f.flags ?? 0, true);
    central.setUint16(10, f.store ? 0 : 8, true);
    central.setUint32(20, body.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, at, true);
    parts.push(new Uint8Array(local.buffer), name, body);
    index.push(new Uint8Array(central.buffer), name);
    at += 30 + name.length + body.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, files.length, true);
  end.setUint32(16, at, true);
  return new Uint8Array([...parts, ...index, new Uint8Array(end.buffer)].flatMap((p) => [...p]));
}

describe('MusicXML compresso (.mxl)', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  const xml = enc(scoreToMusicXml(testPiece()));
  const container = enc('<?xml version="1.0"?><container><rootfiles><rootfile full-path="spartiti/vero.xml"/></rootfiles></container>');

  it('apre lo spartito indicato dal contenitore', async () => {
    const bytes = zip([
      { name: 'altro.xml', data: enc('<x/>') },
      { name: 'META-INF/container.xml', data: container, store: true },
      { name: 'spartiti/vero.xml', data: xml },
    ]);
    const r = await openFile('brano.mxl', bytes);
    expect(r.kind).toBe('musicxml');
    if (r.kind === 'musicxml') expect(buildSteps(r.score).map((s) => s.midis)).toEqual(buildSteps(testPiece()).map((s) => s.midis));
  });

  it('senza contenitore usa il primo MusicXML; gli altri file passano invariati', async () => {
    expect((await openFile('brano.mxl', zip([{ name: 'a.musicxml', data: xml }]))).kind).toBe('musicxml');
    expect((await openFile('brano.mid', twoHandFile())).kind).toBe('midi');
  });

  it('archivi danneggiati, protetti, senza spartito o troppo grandi: messaggio chiaro', async () => {
    const good = zip([{ name: 'a.xml', data: xml }]);
    const broken = good.slice();
    broken.fill(255, 40, 80);
    for (const [bytes, code] of [
      [good.subarray(0, 60), 'compressed-mxl'],
      [broken, 'compressed-mxl'],
      [zip([{ name: 'note.txt', data: enc('ciao') }]), 'compressed-mxl'],
      [zip([{ name: 'a.xml', data: xml, flags: 1 }]), 'compressed-mxl'],
      [zip([{ name: 'a.xml', data: new Uint8Array(IMPORT_LIMITS.maxFileBytes + 10) }]), 'too-large'],
    ] as const) {
      await expect(openFile('x.mxl', bytes)).rejects.toMatchObject({ code });
    }
  });
});

describe('tre versioni di un MIDI', () => {
  /** Sedicesimi a destra, accordi pieni a sinistra. */
  const events: Ev[] = [];
  for (let i = 0; i < 32; i++) {
    if (i % 4 === 0) events.push(on(0, 40), on(0, 47), on(0, 52), on(0, 56));
    events.push(on(0, 72 + (i % 5) * 2), off(120, 72 + (i % 5) * 2));
    if (i % 4 === 3) events.push(off(0, 40), off(0, 47), off(0, 52), off(0, 56));
  }
  const parsed = parseMidiFile(smf([track([...events, END])]));
  const [easy, medium, full] = VERSIONS.map((v) => midiToScore(parsed, { 0: 'both' }, 'x', v));
  const most = (s: typeof easy, h: 'R' | 'L') => Math.max(...buildSteps(s, h).map((x) => x.midis.length));

  it('riducono note e ritmo, e la difficoltà cresce', () => {
    expect([most(easy, 'R'), most(easy, 'L')]).toEqual([1, 1]);
    expect(most(medium, 'L')).toBeLessThanOrEqual(2);
    expect(most(full, 'L')).toBe(4);
    expect(Math.min(...medium.notes.map((n) => n.duration))).toBeGreaterThanOrEqual(0.5);
    const levels = [easy, medium, full].map((s) => difficultyOf(s).level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(levels[2]).toBeGreaterThan(levels[0]);
  });

  it('la completa è identica a prima e solo le altre dichiarano la riduzione', () => {
    expect(full).toEqual(midiToScore(parsed, { 0: 'both' }, 'x'));
    expect([easy, medium, full].map((s) => s.issues.some((i) => i.code === 'simplified'))).toEqual([true, true, false]);
  });
});
