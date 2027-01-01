import { describe, expect, it } from 'vitest';
import { PracticeSession } from '../src/engine/session';
import { ManualClock } from '../src/engine/types';
import {
  GENERIC_PRESET_ID,
  INSTRUMENT_PRESETS,
  findPreset,
  suggestPresetForPort,
  validatePresets,
} from '../src/instruments/presets';
import {
  applyCalibration,
  calibrationBack,
  calibrationNote,
  calibrationResult,
  instrumentFromPreset,
  instrumentKeyCount,
  instrumentRange,
  middleCWarning,
  skipMiddleC,
  startCalibration,
  type CalibrationState,
} from '../src/instruments/profile';
import { FakeMidiProvider, SimulatedKeyboard } from '../src/midi/fake';
import { NoteInputHub } from '../src/midi/input';
import { MidiManager } from '../src/midi/manager';
import { checkRange } from '../src/music/range';
import { buildSteps, midiRangeOf } from '../src/music/timeline';
import { transposeScore } from '../src/music/transpose';
import { testPiece } from './fixtures';

/** Tastiere simulate: numero di tasti → estensione MIDI inviata davvero. */
const SIZES = [
  { keys: 25, lowest: 48, highest: 72 },
  { keys: 49, lowest: 36, highest: 84 },
  { keys: 61, lowest: 36, highest: 96 },
  { keys: 76, lowest: 28, highest: 103 },
  { keys: 88, lowest: 21, highest: 108 },
];

/** Collega una tastiera simulata e fa arrivare i suoi Note On alla calibrazione. */
async function simulated(lowest: number, highest: number, portName: string | null) {
  const provider = new FakeMidiProvider();
  const input = provider.access.addInput('sim', portName);
  const hub = new NoteInputHub(new ManualClock());
  const manager = new MidiManager(provider, hub);
  await manager.connect();
  const keyboard = new SimulatedKeyboard(input, lowest, highest);
  const box: { state: CalibrationState } = { state: startCalibration() };
  hub.onNote((e) => {
    if (e.type === 'noteOn') box.state = calibrationNote(box.state, e.midi, e.source);
  });
  return { keyboard, box, manager, hub };
}

describe('preset degli strumenti (solo dati)', () => {
  it('ogni preset è coerente: tasti = estensione, identificatori unici', () => {
    const { presets, errors } = validatePresets(INSTRUMENT_PRESETS);
    expect(errors).toEqual([]);
    expect(presets).toHaveLength(INSTRUMENT_PRESETS.length);
    for (const p of INSTRUMENT_PRESETS) expect(p.highest - p.lowest + 1).toBe(p.keys);
    expect(INSTRUMENT_PRESETS.filter((p) => p.generic).map((p) => p.keys)).toEqual([25, 32, 37, 49, 54, 61, 73, 76, 88]);
    expect(findPreset(GENERIC_PRESET_ID)?.generic).toBe(true);
  });

  it('il preset Yamaha PSR-E383 dichiara ciò che resta da verificare e cita le fonti', () => {
    const yamaha = findPreset('yamaha-psr-e383')!;
    expect(yamaha.keys).toBe(61);
    // L'estensione MIDI non è dichiarata dal manuale: resta un'ipotesi da confermare.
    expect(yamaha.rangeBasis).toBe('assumed');
    expect(yamaha.guide!.toVerify.length).toBeGreaterThan(0);
    expect(yamaha.guide!.sources.every((s) => s.url.startsWith('https://'))).toBe(true);
    const text = [...yamaha.guide!.steps, ...yamaha.guide!.facts].join(' ');
    expect(text).toContain('USB TO HOST');
    expect(text).not.toMatch(/Bluetooth MIDI è supportato|installa il driver/i);
  });

  it('il nome della porta suggerisce un preset ma non lo impone', () => {
    expect(suggestPresetForPort('PSR-E383')?.id).toBe('yamaha-psr-e383');
    expect(suggestPresetForPort('Yamaha psr-e383 MIDI 1')?.id).toBe('yamaha-psr-e383');
    // Nomi generici, interfacce esterne, porta senza nome: nessun suggerimento.
    expect(suggestPresetForPort('Digital Keyboard')).toBeNull();
    expect(suggestPresetForPort('USB MIDI Interface')).toBeNull();
    expect(suggestPresetForPort(null)).toBeNull();
    expect(suggestPresetForPort('')).toBeNull();
  });

  it('un nuovo modello si aggiunge come dato, senza toccare il motore', () => {
    const { presets, errors } = validatePresets([
      { id: 'acme-73', label: 'Acme Stage 73', brand: 'Acme', lowest: 28, highest: 100, portNameHints: ['ACME'] },
    ]);
    expect(errors).toEqual([]);
    expect(presets[0]).toMatchObject({ keys: 73, rangeBasis: 'assumed', generic: false });
    const all = [...INSTRUMENT_PRESETS, ...presets];
    expect(suggestPresetForPort('ACME Stage MIDI', all)?.id).toBe('acme-73');
    const instrument = instrumentFromPreset(presets[0], 'pro-1');
    expect(checkRange(testPiece(), instrumentRange(instrument)).fits).toBe(true);
  });

  it('rifiuta preset malformati con un messaggio per ciascuno', () => {
    const { presets, errors } = validatePresets([
      { id: 'ok', label: 'Valido', lowest: 36, highest: 96 },
      { id: 'ok', label: 'Doppione', lowest: 36, highest: 96 },
      { label: 'Senza id', lowest: 36, highest: 96 },
      { id: 'rovescio', label: 'Rovesciato', lowest: 96, highest: 36 },
      { id: 'fuori', label: 'Fuori scala', lowest: 0, highest: 200 },
      { id: 'conti', label: 'Tasti sbagliati', lowest: 36, highest: 96, keys: 88 },
      'non un oggetto',
    ]);
    expect(presets.map((p) => p.id)).toEqual(['ok']);
    expect(errors).toHaveLength(6);
    expect(validatePresets({}).errors).toHaveLength(1);
  });
});

describe('calibrazione con tastiere simulate', () => {
  for (const size of SIZES) {
    it(`${size.keys} tasti: rileva l'estensione ricevuta davvero`, async () => {
      const { keyboard, box } = await simulated(size.lowest, size.highest, `Tastiera ${size.keys}`);
      expect(keyboard.keys).toBe(size.keys);
      keyboard.tapLowest();
      expect(box.state.step).toBe('highest');
      keyboard.tapHighest();
      expect(box.state.step).toBe('middleC');
      expect(keyboard.tap(60)).toBe(true); // tutte e cinque le taglie hanno il Do centrale
      const result = calibrationResult(box.state)!;
      expect(result).toEqual({ lowest: size.lowest, highest: size.highest, middleC: 60, keys: size.keys, middleCOffset: 0, by: 'midi' });
      expect(middleCWarning(result.middleCOffset)).toBeNull();

      const instrument = applyCalibration({ profileId: 'pro-1', name: `La mia ${size.keys} tasti` }, result, 1234);
      expect(instrument).toMatchObject({ kind: 'calibrated', presetId: null, calibratedAt: 1234, calibratedBy: 'midi', profileId: 'pro-1' });
      expect(instrumentKeyCount(instrument)).toBe(size.keys);
    });
  }

  it('dispositivo dal nome sconosciuto: nessun preset, la calibrazione basta', async () => {
    const { keyboard, box, manager } = await simulated(41, 84, null);
    const port = manager.getState();
    expect(port.selectedName).toBe('Porta MIDI senza nome');
    expect(suggestPresetForPort(port.selectedName)).toBeNull();
    keyboard.tapLowest();
    keyboard.tapHighest();
    box.state = skipMiddleC(box.state); // l'allievo non sa dove sia il Do centrale
    const result = calibrationResult(box.state)!;
    expect(result).toEqual({ lowest: 41, highest: 84, middleC: null, keys: 44, middleCOffset: null, by: 'midi' });
    const instrument = applyCalibration({ profileId: 'pro-1', name: 'Tastiera senza nome' }, result);
    expect(instrument.presetId).toBeNull();
    expect(checkRange(testPiece(), instrumentRange(instrument)).fits).toBe(true);
  });

  it('estensione indicata sulla tastiera a schermo: salvata come «a mano», non come misurata', async () => {
    const { keyboard, box, hub } = await simulated(36, 96, 'Tastiera 61');
    keyboard.tapLowest(); // tasto vero, via MIDI
    hub.demoNoteOn(96); // tasto indicato a schermo
    hub.demoNoteOff(96);
    expect(box.state).toMatchObject({ step: 'middleC', lowest: 36, highest: 96, manual: true });
    const result = calibrationResult(skipMiddleC(box.state))!;
    expect(result.by).toBe('manual');
    expect(applyCalibration({ profileId: 'pro-1', name: 'Senza MIDI' }, result).calibratedBy).toBe('manual');

    // Ricominciando da capo con i soli tasti veri torna a essere una misura.
    box.state = calibrationBack(calibrationBack(box.state));
    expect(box.state).toEqual(startCalibration());
    keyboard.tapLowest();
    keyboard.tapHighest();
    expect(calibrationResult(skipMiddleC(box.state))!.by).toBe('midi');
  });

  it('non accetta tasti incoerenti e spiega perché', () => {
    let s = calibrationNote(startCalibration(), 60);
    s = calibrationNote(s, 55); // più grave del primo
    expect(s.step).toBe('highest');
    expect(s.error).toMatch(/più acuto/);
    s = calibrationNote(s, 65); // troppo vicino
    expect(s.step).toBe('highest');
    expect(s.error).toMatch(/troppo vicini/);
    s = calibrationNote(s, 96);
    expect(s).toMatchObject({ step: 'middleC', lowest: 60, highest: 96, error: null });
    s = calibrationNote(s, 40); // fuori dall'estensione rilevata
    expect(s.step).toBe('middleC');
    expect(s.error).toMatch(/fuori/);
    s = calibrationNote(s, 62); // non è un Do
    expect(s.step).toBe('middleC');
    expect(s.error).toMatch(/non è un Do/);
    expect(calibrationResult(s)).toBeNull();
    s = calibrationNote(s, 72);
    expect(calibrationResult(s)).toMatchObject({ middleC: 72, middleCOffset: 12 });
  });

  it('si può tornare indietro per correggere un tasto premuto per sbaglio', () => {
    let s = calibrationNote(startCalibration(), 50);
    s = calibrationBack(s);
    expect(s).toEqual(startCalibration());
    s = calibrationNote(calibrationNote(s, 36), 90);
    s = calibrationBack(s);
    expect(s).toMatchObject({ step: 'highest', lowest: 36, highest: null });
    s = skipMiddleC(calibrationNote(s, 96));
    expect(calibrationBack(s).step).toBe('middleC');
  });

  it('segnala una trasposizione o un cambio d\'ottava attivi sullo strumento', () => {
    expect(middleCWarning(null)).toBeNull();
    expect(middleCWarning(0)).toBeNull();
    expect(middleCWarning(12)).toMatch(/un'ottava sopra/);
    expect(middleCWarning(-24)).toMatch(/2 ottave sotto/);
    expect(middleCWarning(-2)).toMatch(/2 semitoni sotto/);
  });

  it('ricalibrare dopo un cambio d\'ottava aggiorna l\'estensione e conserva lo strumento', async () => {
    const preset = findPreset('yamaha-psr-e383')!;
    const original = { ...instrumentFromPreset(preset, 'pro-1', 100), portName: 'Digital Keyboard' };
    // Stessa tastiera, ma con l'ottava spostata di +1: i tasti inviano numeri più alti.
    const { keyboard, box } = await simulated(48, 108, 'Digital Keyboard');
    keyboard.tapLowest();
    keyboard.tapHighest();
    keyboard.tap(72); // il tasto del Do centrale ora invia 72
    const result = calibrationResult(box.state)!;
    expect(result.middleCOffset).toBe(12);
    expect(middleCWarning(result.middleCOffset)).not.toBeNull();
    const recalibrated = applyCalibration(original, result, 999);
    expect(recalibrated).toMatchObject({
      id: original.id,
      createdAt: 100,
      presetId: 'yamaha-psr-e383',
      portName: 'Digital Keyboard',
      kind: 'calibrated',
      lowest: 48,
      highest: 108,
      middleC: 72,
      calibratedAt: 999,
    });
  });
});

describe('brano ed estensione dello strumento', () => {
  it('il brano di prova occupa MIDI 43–67', () => {
    expect(midiRangeOf(testPiece(), 'both')).toEqual({ low: 43, high: 67 });
  });

  it('25 tasti: segnala le note fuori estensione e propone una trasposizione, senza applicarla', () => {
    const score = testPiece();
    const check = checkRange(score, { lowest: 48, highest: 72 });
    expect(check.fits).toBe(false);
    expect(check.below).toEqual([43]);
    expect(check.above).toEqual([]);
    expect(check.outOfRangeNotes).toBeGreaterThan(0);
    expect(check.suggestion).toBe(5);
    // Proporre non è applicare: lo spartito è quello di prima.
    expect(score.transposedBy).toBe(0);
    expect(midiRangeOf(score, 'both')).toEqual({ low: 43, high: 67 });
  });

  for (const size of SIZES.filter((s) => s.keys !== 25)) {
    it(`${size.keys} tasti: il brano è suonabile senza trasposizione`, () => {
      const check = checkRange(testPiece(), { lowest: size.lowest, highest: size.highest });
      expect(check).toMatchObject({ fits: true, below: [], above: [], outOfRangeNotes: 0, suggestion: null });
    });
  }

  it('una mano sola può rientrare nell\'estensione anche se il brano intero non rientra', () => {
    const range = { lowest: 48, highest: 72 };
    expect(checkRange(testPiece(), range, 'R').fits).toBe(true);
    expect(checkRange(testPiece(), range, 'L').fits).toBe(false);
  });

  it('nessuna trasposizione proposta quando il brano è più ampio dello strumento', () => {
    const check = checkRange(testPiece(), { lowest: 60, highest: 72 });
    expect(check.fits).toBe(false);
    expect(check.suggestion).toBeNull();
  });

  it('trasposizione accettata: spartito, tasti e valutazione usano la stessa versione', async () => {
    const original = testPiece();
    const range = { lowest: 48, highest: 72 };
    const suggestion = checkRange(original, range).suggestion!;
    const transposed = transposeScore(original, suggestion);
    expect(transposed.transposedBy).toBe(5);
    expect(checkRange(transposed, range).fits).toBe(true);
    // Stessi eventi, stessi identificatori: cambia solo l'altezza.
    expect(transposed.notes.map((n) => n.id)).toEqual(original.notes.map((n) => n.id));
    const before = buildSteps(original);
    const after = buildSteps(transposed);
    expect(after.map((s) => s.onset)).toEqual(before.map((s) => s.onset));
    expect(after.map((s) => s.midis)).toEqual(before.map((s) => s.midis.map((m) => m + 5)));

    // La tastiera a 25 tasti ora può suonare tutto il brano e il motore valuta la versione trasposta.
    const clock = new ManualClock();
    const { keyboard, hub } = await simulated(48, 72, 'Mini 25');
    const session = new PracticeSession(transposed, { clock, mode: 'wait' });
    hub.onNote((e) => {
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, clock.now(), e.source);
    });
    expect(session.getSnapshot().step?.midis).toEqual([53, 65]);
    for (const step of after) {
      clock.advance(600);
      for (const midi of step.midis) expect(keyboard.tap(midi)).toBe(true);
    }
    expect(session.getSnapshot().status).toBe('finished');
    expect(session.result()).toMatchObject({ completed: true, wrongNotes: 0, transposedBy: 5 });

    // La versione originale, sulla stessa tastiera, si ferma alla nota che lo strumento non ha.
    const stuck = new PracticeSession(original, { clock, mode: 'wait' });
    const off = hub.onNote((e) => {
      if (e.type === 'noteOn') stuck.handleNoteOn(e.midi, clock.now(), e.source);
    });
    for (const step of before) {
      clock.advance(600);
      for (const midi of step.midis) keyboard.tap(midi);
    }
    off();
    expect(stuck.getSnapshot().status).not.toBe('finished');
    expect(stuck.getSnapshot().step?.midis).toContain(43);
  });
});
