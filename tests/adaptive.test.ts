import { describe, expect, it } from 'vitest';
import { isStable, suggestNext } from '../src/adaptive/rules';
import { pickRetryPassages } from '../src/engine/passages';
import { emptyStats, type AttemptResult, type MeasureStats } from '../src/engine/types';

function measures(patches: Array<Partial<MeasureStats>>): MeasureStats[] {
  return patches.map((p, i) => ({ ...emptyStats(i, i + 1), expected: 5, hit: 5, ...p }));
}

function attempt(overrides: Partial<AttemptResult> = {}): AttemptResult {
  const perMeasure = overrides.perMeasure ?? measures([{}, {}, {}, {}]);
  const bpm = overrides.bpm ?? 60;
  return {
    mode: 'wait',
    hands: 'both',
    bpm,
    loop: null,
    completed: true,
    durationMs: 30000,
    expectedNotes: 20,
    correctNotes: 20,
    wrongNotes: 0,
    missed: 0,
    onTime: 0,
    early: 0,
    late: 0,
    passes: 0,
    perMeasure,
    passages: pickRetryPassages(perMeasure, bpm),
    view: 'both',
    demo: false,
    transposedBy: 0,
    ...overrides,
  };
}

const CTX = { twoHands: true, targetBpm: 80 };

describe('regole adattive', () => {
  it('nessun tentativo, nessuna proposta', () => {
    expect(suggestNext([], CTX)).toEqual([]);
  });

  it('errori concentrati nelle stesse battute → loop breve a tempo ridotto', () => {
    const last = attempt({
      wrongNotes: 4,
      perMeasure: measures([{}, { wrong: 3 }, { wrong: 1 }, {}]),
    });
    const [s] = suggestNext([last], CTX);
    expect(s.kind).toBe('loop');
    expect(s.action).toMatchObject({ loop: { start: 1, end: 2 }, bpm: 44, mode: 'wait' });
    expect(s.title).toBe('Ripeti le battute 2–3 a 44 BPM');
    expect(s.reason).toMatch(/100% degli errori è concentrato nelle battute 2–3/);
  });

  it('errori sparsi in tutto il brano → nessun loop', () => {
    const last = attempt({
      wrongNotes: 4,
      perMeasure: measures([{ wrong: 1 }, { wrong: 1 }, { wrong: 1 }, { wrong: 1 }]),
    });
    expect(suggestNext([last], CTX).some((s) => s.kind === 'loop')).toBe(false);
  });

  it('note giuste ma attacchi irregolari → esercizio ritmico rallentato', () => {
    const last = attempt({
      mode: 'timed',
      bpm: 80,
      correctNotes: 19,
      missed: 1,
      onTime: 11,
      early: 2,
      late: 6,
      perMeasure: measures([{ late: 2 }, { late: 2 }, { early: 2 }, { late: 2 }]),
    });
    const [s] = suggestNext([last], CTX);
    expect(s.kind).toBe('rhythm');
    expect(s.action).toMatchObject({ bpm: 60, mode: 'timed' });
    expect(s.reason).toMatch(/Le note sono giuste/);
    expect(s.reason).toMatch(/in ritardo/);
  });

  it('difficoltà a mani unite → mani separate, solo se le parti sono identificate', () => {
    const last = attempt({
      wrongNotes: 9,
      perMeasure: measures([{ wrong: 2 }, { wrong: 2 }, { wrong: 2 }, { wrong: 3 }]),
    });
    const withHands = suggestNext([last], CTX);
    expect(withHands.map((s) => s.kind)).toEqual(['separate-hands']);
    expect(withHands[0].action).toMatchObject({ hands: 'R' });
    expect(withHands[0].reason).toMatch(/9 tasti sbagliati su 20 note/);

    const single = suggestNext([last], { twoHands: false, targetBpm: 80 });
    expect(single.some((s) => s.kind === 'separate-hands')).toBe(false);
  });

  it('due tentativi stabili in "Aspetta che suoni" → passare ad "A tempo"', () => {
    const [s] = suggestNext([attempt(), attempt()], CTX);
    expect(s.kind).toBe('raise-tempo');
    expect(s.action).toMatchObject({ mode: 'timed', bpm: 44 });
  });

  it('un solo tentativo stabile non basta', () => {
    expect(suggestNext([attempt()], CTX)).toEqual([]);
    expect(suggestNext([attempt(), attempt({ wrongNotes: 8 })], CTX)).toEqual([]);
  });

  it('mani separate stabili → unire le mani', () => {
    const a = attempt({ hands: 'R' });
    const [s] = suggestNext([a, a], CTX);
    expect(s.kind).toBe('together');
    expect(s.action).toMatchObject({ hands: 'both' });
  });

  it('"A tempo" stabile sotto il tempo del brano → tempo più alto; al tempo del brano → meno aiuti', () => {
    const slow = attempt({ mode: 'timed', bpm: 60, onTime: 19, early: 1 });
    const [up] = suggestNext([slow, slow], CTX);
    expect(up.kind).toBe('raise-tempo');
    expect(up.action).toMatchObject({ bpm: 68, mode: 'timed' });
    expect(up.title).toBe('Alza il tempo a 68 BPM');

    const atTempo = attempt({ mode: 'timed', bpm: 80, onTime: 20 });
    const [fewer] = suggestNext([atTempo, atTempo], CTX);
    expect(fewer.kind).toBe('fewer-aids');
    expect(fewer.action).toMatchObject({ view: 'score' });

    const scoreOnly = attempt({ mode: 'timed', bpm: 80, onTime: 20, view: 'score' });
    expect(suggestNext([scoreOnly, scoreOnly], CTX)).toEqual([]);
  });

  it('rallentare o usare più aiuti non rende "peggiore" un tentativo', () => {
    const slowWithAids = attempt({ mode: 'timed', bpm: 40, onTime: 20, view: 'keys' });
    const fastNoAids = attempt({ mode: 'timed', bpm: 120, onTime: 20, view: 'score' });
    expect(isStable(slowWithAids)).toBe(true);
    expect(isStable(fastNoAids)).toBe(true);
  });

  it('se non c\'è altro, ripropone il passaggio più debole con battute e tempo', () => {
    const last = attempt({
      wrongNotes: 2,
      perMeasure: measures([{}, {}, { wrong: 2 }, {}]),
    });
    const [s] = suggestNext([last], CTX);
    expect(s.kind).toBe('again');
    expect(s.title).toBe('Riprova la battuta 3 a 44 BPM');
    expect(s.action).toMatchObject({ loop: { start: 2, end: 2 }, bpm: 44 });
  });

  it('ogni proposta spiega il motivo', () => {
    const cases = [
      [attempt({ wrongNotes: 4, perMeasure: measures([{}, { wrong: 4 }, {}, {}]) })],
      [attempt(), attempt()],
      [attempt({ wrongNotes: 9, perMeasure: measures([{ wrong: 2 }, { wrong: 2 }, { wrong: 2 }, { wrong: 3 }]) })],
    ];
    for (const attempts of cases) {
      const out = suggestNext(attempts, CTX);
      expect(out.length).toBeGreaterThan(0);
      for (const s of out) {
        expect(s.title.length).toBeGreaterThan(5);
        expect(s.reason.length).toBeGreaterThan(20);
      }
    }
  });
});
