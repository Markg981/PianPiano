import { describe, expect, it } from 'vitest';
import { TimedEngine, type TimedOptions } from '../src/engine/timed';
import { pickRetryPassages } from '../src/engine/passages';
import { buildSteps } from '../src/music/timeline';
import { quarterPiece } from './fixtures';

// 60 BPM: un battito = 1000 ms. Conteggio iniziale di 4 battiti → il brano parte a 4000 ms.
const BASE: TimedOptions = {
  bpm: 60,
  countInBeats: 4,
  startBeat: 0,
  rangeStart: 0,
  rangeEnd: 16,
  loop: false,
  onTimeToleranceMs: 90,
  matchWindowMs: 280,
};
const NOTES = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 64, 60]; // battiti 0…12

function make(overrides: Partial<TimedOptions> = {}) {
  const steps = buildSteps(quarterPiece());
  const eng = new TimedEngine(steps, { ...BASE, ...overrides });
  return eng;
}

describe('"A tempo" con orologio simulato', () => {
  it('esecuzione puntuale: tutte le note giuste e a tempo', () => {
    const eng = make();
    eng.start(0);
    NOTES.forEach((midi, beat) => {
      const ev = eng.noteOn(midi, 4000 + beat * 1000 + 20);
      expect(ev[0].type).toBe('hit');
    });
    const events = eng.tick(4000 + 16000);
    expect(events.map((e) => e.type)).toEqual(['finished']);
    const r = eng.result();
    expect(r).toMatchObject({ expected: 13, hit: 13, onTime: 13, early: 0, late: 0, missed: 0, extra: 0, passes: 1 });
    expect(r.meanAbsDeltaMs).toBeCloseTo(20);
  });

  it('conta separatamente errori di altezza ed errori di ritmo', () => {
    const eng = make();
    eng.start(0);
    expect(eng.noteOn(60, 1000)).toEqual([]); // prova durante il conteggio: ignorata

    expect(eng.noteOn(60, 4000)[0]).toMatchObject({ type: 'hit', target: { timing: 'on-time' } });
    expect(eng.noteOn(62, 5000 - 150)[0]).toMatchObject({ type: 'hit', target: { timing: 'early' } });
    expect(eng.noteOn(64, 6000 + 200)[0]).toMatchObject({ type: 'hit', target: { timing: 'late' } });
    // Al posto del Fa (battito 3) arriva un Do diesis: nota in più + omissione del Fa.
    expect(eng.noteOn(61, 7000)[0]).toMatchObject({ type: 'extra', midi: 61, measureIndex: 0 });
    expect(eng.noteOn(67, 8000 + 50)[0]).toMatchObject({ type: 'hit', target: { timing: 'on-time' } });

    const events = eng.tick(30000);
    expect(events.filter((e) => e.type === 'miss')).toHaveLength(9);
    expect(events.at(-1)?.type).toBe('finished');

    const r = eng.result();
    // Altezza: 4 note giuste, 9 omissioni, 1 nota in più.
    expect(r).toMatchObject({ expected: 13, hit: 4, missed: 9, extra: 1 });
    // Ritmo, solo sulle note giuste: 2 puntuali, 1 in anticipo, 1 in ritardo.
    expect(r).toMatchObject({ onTime: 2, early: 1, late: 1 });
    expect(r.perMeasure[0]).toMatchObject({
      measureNumber: 1,
      expected: 4,
      hit: 3,
      onTime: 1,
      early: 1,
      late: 1,
      missed: 1,
      extra: 1,
    });
  });

  it('il cursore prosegue anche se non si suona nulla', () => {
    const eng = make();
    eng.start(0);
    expect(eng.countInRemaining(0)).toBe(4);
    expect(eng.countInRemaining(2500)).toBe(2);
    expect(eng.countInRemaining(4000)).toBe(0);
    eng.tick(6500);
    expect(eng.positionBeat(6500)).toBeCloseTo(2.5);
    expect(eng.state).toBe('running');
    eng.tick(25000);
    expect(eng.state).toBe('finished');
    expect(eng.result().missed).toBe(13);
  });

  it('una nota troppo lontana dal suo momento non viene abbinata', () => {
    const eng = make();
    eng.start(0);
    // Il Re è atteso a 5000 ms: suonato a 5400 è fuori dalla finestra di 280 ms.
    eng.noteOn(60, 4000);
    expect(eng.noteOn(62, 5400)[0].type).toBe('extra');
  });

  it('negli esercizi di solo ritmo vale qualunque tasto', () => {
    const eng = make({ anyPitch: true });
    eng.start(0);
    expect(eng.noteOn(72, 4000)[0]).toMatchObject({ type: 'hit', target: { timing: 'on-time' } });
    expect(eng.noteOn(72, 5000 + 150)[0]).toMatchObject({ type: 'hit', target: { timing: 'late' } });
  });

  it('pausa: le note non ancora dovute non diventano omissioni; ripresa con nuovo conteggio', () => {
    const eng = make();
    eng.start(0);
    eng.noteOn(60, 4000);
    eng.noteOn(62, 5000);
    eng.pause(5500);
    expect(eng.state).toBe('paused');
    expect(eng.positionBeat(9999)).toBeCloseTo(1.5);
    expect(eng.result()).toMatchObject({ expected: 2, hit: 2, missed: 0 });
    expect(eng.noteOn(64, 6000)).toEqual([]);

    eng.resume(10000, 0); // riparte dall'inizio della battuta
    expect(eng.countInRemaining(10000)).toBe(4);
    expect(eng.positionBeat(14000)).toBeCloseTo(0);
    expect(eng.noteOn(60, 14000)[0].type).toBe('hit');
  });

  it('loop tra battute: il tempo riparte dalla prima battuta del loop', () => {
    // Loop sulla battuta 2 (battiti 4–8), senza conteggio per semplicità.
    const eng = make({ startBeat: 4, rangeStart: 4, rangeEnd: 8, loop: true, countInBeats: 0 });
    eng.start(0);
    [67, 65, 64, 62].forEach((m, i) => eng.noteOn(m, i * 1000));
    // Primo attacco del secondo giro leggermente in anticipo: deve essere riconosciuto.
    expect(eng.noteOn(67, 3950)[0]).toMatchObject({ type: 'hit', target: { timing: 'on-time', beat: 4 } });
    const events = eng.tick(4100);
    expect(events).toEqual([{ type: 'loop', pass: 1 }]);
    expect(eng.positionBeat(4500)).toBeCloseTo(4.5);
    expect(eng.state).toBe('running');
    eng.tick(8100);
    expect(eng.passes).toBe(2);
    eng.stop(8200);
    const r = eng.result();
    expect(r.hit).toBe(5);
    expect(r.missed).toBe(3); // il resto del secondo giro
    expect(r.perMeasure).toHaveLength(1);
    expect(r.perMeasure[0].measureNumber).toBe(2);
  });
});

describe('passaggi da riprovare', () => {
  it('propone al massimo tre passaggi, con battute e tempo', () => {
    const eng = make();
    eng.start(0);
    // Battuta 1 perfetta, battute 2 e 3 saltate, battuta 4 suonata.
    [60, 62, 64, 65].forEach((m, i) => eng.noteOn(m, 4000 + i * 1000));
    eng.noteOn(60, 4000 + 12000);
    eng.tick(40000);
    const passages = pickRetryPassages(eng.result().perMeasure, 60);
    expect(passages.length).toBeGreaterThanOrEqual(1);
    expect(passages.length).toBeLessThanOrEqual(3);
    expect(passages[0]).toMatchObject({ fromNumber: 2, toNumber: 3, startMeasure: 1, endMeasure: 2 });
    expect(passages[0].text).toMatch(/^Riprova le battute 2–3 a \d+ BPM$/);
    expect(passages[0].suggestedBpm).toBeLessThan(60);
  });

  it('nessun passaggio se è andato tutto bene', () => {
    const eng = make();
    eng.start(0);
    NOTES.forEach((m, i) => eng.noteOn(m, 4000 + i * 1000));
    eng.tick(40000);
    expect(pickRetryPassages(eng.result().perMeasure, 60)).toEqual([]);
  });
});
