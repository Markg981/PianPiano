import { describe, expect, it } from 'vitest';
import { buildScore } from '../src/content/dsl';
import { PracticeSession } from '../src/engine/session';
import { TOUCH_CONFIG, TouchMeter, touchKey, touchPlan } from '../src/engine/touch';
import { ManualClock } from '../src/engine/types';

const score = () =>
  buildScore({
    title: 'Tocco',
    tempo: 60,
    rh: '(C4:q D4:q E4:q F4:q | G4:h) r:h | G4:q! F4:q! E4:q! D4:q! | (E4:q E4:q F4:q) r:q',
    lh: 'C3:w | C3:w | C3:w | (C3+E3:h D3+F3:h)',
  });

describe('il tocco: che cosa chiede lo spartito', () => {
  it('trova i passaggi sotto gli archi e le note con il puntino', () => {
    const plan = touchPlan(score(), 'R');
    // Do–Re, Re–Mi, Mi–Fa, Fa–Sol; nell'ultimo arco Mi–Mi è una nota ribattuta e non conta.
    expect(plan.links).toHaveLength(5);
    expect(plan.links[0]).toEqual({ from: [touchKey(0, 60)], to: [touchKey(1, 62)] });
    expect(plan.links[4]).toEqual({ from: [touchKey(13, 64)], to: [touchKey(14, 65)] });
    expect([...plan.staccato.keys()]).toEqual([touchKey(8, 67), touchKey(9, 65), touchKey(10, 64), touchKey(11, 62)]);
    expect(plan.staccato.get(touchKey(8, 67))).toBe(1);
  });

  it('segue le mani scelte e tratta un accordo come un solo momento', () => {
    expect(touchPlan(score(), 'L').links).toEqual([{ from: [touchKey(12, 48), touchKey(12, 52)], to: [touchKey(14, 50), touchKey(14, 53)] }]);
    expect(touchPlan(score(), 'L').staccato.size).toBe(0);
    expect(touchPlan(score(), 'both').links).toHaveLength(6);
  });

  it('una pausa dentro l’arco spezza il passaggio', () => {
    const s = buildScore({ title: 'x', tempo: 60, rh: '(C4:q r:q E4:q F4:q)' });
    expect(touchPlan(s, 'both').links).toEqual([{ from: [touchKey(2, 64)], to: [touchKey(3, 65)] }]);
  });
});

describe('il tocco: la misura', () => {
  const plan = () => touchPlan(score(), 'R');

  it('legato: unito se il tasto resta giù fino all’attacco successivo (o quasi)', () => {
    const m = new TouchMeter();
    // Do tenuto oltre l'attacco del Re (sovrapposto), Re lasciato 50 ms prima del Mi, Mi lasciato 300 ms prima del Fa.
    m.hit(0, 60, 0);
    m.hit(1, 62, 1000);
    m.release(60, 1040);
    m.release(62, 1950);
    m.hit(2, 64, 2000);
    m.release(64, 2700);
    m.hit(3, 65, 3000);
    m.hit(4, 67, 4000); // il Fa è ancora giù: unito
    const r = m.report(plan(), 60, 5000)!;
    expect(r.legato).toEqual({ ok: 3, total: 4 });
    expect(r.staccato).toBeUndefined();
  });

  it('staccato: corta se dura al massimo metà del suo valore', () => {
    const m = new TouchMeter();
    const play = (onset: number, midi: number, at: number, held: number) => {
      m.hit(onset, midi, at);
      m.release(midi, at + held);
    };
    play(8, 67, 8000, 150);
    play(9, 65, 9000, 480);
    play(10, 64, 10000, 520); // più di metà di un quarto a 60 BPM
    play(11, 62, 11000, 900);
    expect(m.report(plan(), 60, 12000)!.staccato).toEqual({ ok: 2, total: 4 });
    // A un tempo veloce la soglia non scende sotto il minimo.
    expect(TOUCH_CONFIG.staccatoFloorMs).toBeGreaterThan(60000 / 200 / 2);
    const fast = new TouchMeter();
    for (const [i, midi] of [67, 65, 64, 62].entries()) {
      fast.hit(8 + i, midi, i * 300);
      fast.release(midi, i * 300 + 200);
    }
    expect(fast.report(plan(), 200, 5000)!.staccato).toEqual({ ok: 4, total: 4 });
  });

  it('non dice nulla con pochi passaggi, o se una nota non viene dalla tastiera via cavo', () => {
    const m = new TouchMeter();
    m.hit(0, 60, 0);
    m.hit(1, 62, 1000);
    m.hit(2, 64, 2000);
    expect(m.report(plan(), 60, 3000)).toBeNull(); // due passaggi soltanto
    m.hit(3, 65, 3000);
    expect(m.report(plan(), 60, 4000)!.legato).toEqual({ ok: 3, total: 3 });
    m.spoil();
    expect(m.report(plan(), 60, 4000)).toBeNull();
    m.reset();
    expect(m.report(plan(), 60, 4000)).toBeNull();
  });

  it('un tasto ribattuto dopo lo stacco non allunga la nota attesa', () => {
    const m = new TouchMeter();
    m.hit(0, 60, 0);
    m.release(60, 200);
    m.release(60, 900); // stacco di una ribattuta non attesa: ignorato
    m.hit(1, 62, 1000);
    m.hit(2, 64, 2000);
    m.hit(3, 65, 3000);
    expect(m.report(plan(), 60, 4000)!.legato).toEqual({ ok: 2, total: 3 });
  });
});

describe('il tocco nella sessione di pratica', () => {
  const session = (mode: 'wait' | 'timed') => {
    const clock = new ManualClock(0);
    const s = new PracticeSession(score(), { clock, mode, hands: 'R', bpm: 60, countInBeats: 0 });
    return { s, clock };
  };

  it('«Aspetta che suoni»: misura archi e puntini con la tastiera via cavo', () => {
    const { s, clock } = session('wait');
    expect(s.asksTouch()).toBe(true);
    const notes: Array<[number, number]> = [
      [60, 900], [62, 900], [64, 900], [65, 900], [67, 1500], // legato: ogni tasto lasciato dopo l'attacco successivo
      [67, 150], [65, 150], [64, 700], [62, 150], // tre staccati corti, uno lungo
      [64, 300], [64, 300], [65, 300],
    ];
    let t = 0;
    let previous: { midi: number; off: number } | null = null;
    for (const [midi, held] of notes) {
      clock.set(t);
      s.handleNoteOn(midi, t, 'midi');
      // Lo stacco della nota prima arriva 40 ms dopo questo attacco se era tenuta a lungo.
      if (previous) s.handleNoteOff(previous.midi, Math.min(previous.off, t + 40) > t ? t + 40 : previous.off, 'midi');
      previous = { midi, off: t + held };
      t += 800;
    }
    const r = s.result()!;
    expect(r.completed).toBe(true);
    expect(r.touch?.legato).toEqual({ ok: 4, total: 5 });
    expect(r.touch?.staccato).toEqual({ ok: 3, total: 4 });
  });

  it('dal microfono o dalla tastiera a schermo non si misura', () => {
    for (const source of ['mic', 'demo'] as const) {
      const { s } = session('wait');
      let t = 0;
      for (const midi of [60, 62, 64, 65, 67]) {
        s.handleNoteOn(midi, t, source);
        s.handleNoteOff(midi, t + 900, source);
        t += 800;
      }
      expect(s.result()!.touch).toBeUndefined();
    }
  });

  it('«A tempo»: gli stessi conteggi, senza toccare quelli del ritmo', () => {
    const { s, clock } = session('timed');
    s.start();
    const beat = 1000;
    const plays: Array<[number, number, number]> = [
      [0, 60, 1050], [1, 62, 1050], [2, 64, 1050], [3, 65, 1050], [4, 67, 1800],
      [8, 67, 200], [9, 65, 200], [10, 64, 200], [11, 62, 200],
    ];
    const events = plays.flatMap(([b, midi, held]) => [
      { at: b * beat, on: true, midi },
      { at: b * beat + held, on: false, midi },
    ]);
    events.sort((a, b) => a.at - b.at || Number(a.on) - Number(b.on));
    for (const e of events) {
      clock.set(e.at);
      s.tick();
      if (e.on) s.handleNoteOn(e.midi, e.at, 'midi');
      else s.handleNoteOff(e.midi, e.at, 'midi');
    }
    clock.set(12000);
    s.tick();
    const r = s.result()!;
    expect(r.onTime).toBe(9);
    expect(r.touch?.legato).toEqual({ ok: 4, total: 4 });
    expect(r.touch?.staccato).toEqual({ ok: 4, total: 4 });
  });

  it('uno spartito senza archi né puntini non chiede nulla', () => {
    const clock = new ManualClock(0);
    const plain = new PracticeSession(buildScore({ title: 'x', tempo: 60, rh: 'C4:q D4:q E4:q F4:q' }), { clock });
    expect(plain.asksTouch()).toBe(false);
    for (const [i, midi] of [60, 62, 64, 65].entries()) plain.handleNoteOn(midi, i * 500, 'midi');
    expect(plain.result()!.touch).toBeUndefined();
  });
});
