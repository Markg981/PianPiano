import { describe, expect, it } from 'vitest';
import { buildScore } from '../src/content/dsl';
import { DynamicsMeter, dynamicsPlan } from '../src/engine/dynamics';
import { PracticeSession } from '../src/engine/session';
import { ManualClock } from '../src/engine/types';
import { dynamicRegions, levelAt, velocityAt } from '../src/music/dynamics';
import { buildSteps } from '../src/music/timeline';

const score = () =>
  buildScore({
    title: 'Dinamica',
    tempo: 60,
    rh: '^p C4:q D4:q E4:q F4:q | ^f G4:q A4:q G4:q F4:q | ^< C4:q D4:q E4:q F4:q | ^mf G4:w',
  });

describe('dinamica: che cosa dice lo spartito', () => {
  it('ogni battito ha il suo segno; senza segni vale mezzoforte', () => {
    const s = score();
    expect(levelAt(s, 0)).toBe('p');
    expect(levelAt(s, 3.5)).toBe('p');
    expect(levelAt(s, 4)).toBe('f');
    expect(levelAt(buildScore({ title: 'x', tempo: 60, rh: 'C4:w' }), 0)).toBe('mf');
    expect(velocityAt(buildScore({ title: 'x', tempo: 60, rh: 'C4:w' }), 0)).toBeUndefined();
  });

  it('i tratti da confrontare si fermano dove comincia una forcella', () => {
    expect(dynamicRegions(score())).toEqual([
      { start: 0, end: 4, level: 'p' },
      { start: 4, end: 8, level: 'f' },
      { start: 12, end: 16, level: 'mf' },
    ]);
  });

  it('una forcella che non arriva a un segno cresce comunque', () => {
    const s = buildScore({ title: 'x', tempo: 60, rh: '^p C4:q ^< D4:q E4:q F4:q' });
    expect(velocityAt(s, 3)!).toBeGreaterThan(velocityAt(s, 1)!);
  });
});

describe('dinamica: la misura', () => {
  const play = (velocities: number[]) => {
    const s = score();
    const meter = new DynamicsMeter();
    buildSteps(s, 'R').forEach((step, i) => meter.hit(step.onset, velocities[i]));
    return meter.report(dynamicsPlan(s));
  };
  const soft = [40, 42, 38, 41];
  const loud = [90, 92, 88, 91];

  it('piano, forte e crescendo suonati come scritti', () => {
    // p → f, poi il crescendo; da f a mf dopo la forcella il confronto è tra i due tratti misurati.
    expect(play([...soft, ...loud, 50, 60, 70, 80, 85])).toEqual({ ok: 2, total: 2 });
  });

  it('tutto alla stessa forza (ma non identica): i cambi non si sentono', () => {
    expect(play([58, 64, 60, 62, 58, 64, 60, 62, 58, 64, 60, 62, 60])).toEqual({ ok: 0, total: 2 });
  });

  it('tastiera a tocco fisso: nessuna misura', () => {
    expect(play(Array(13).fill(100))).toBeNull();
  });

  it('una nota senza forza (microfono, tastiera virtuale) annulla la misura', () => {
    const s = score();
    const meter = new DynamicsMeter();
    buildSteps(s, 'R').forEach((step, i) => meter.hit(step.onset, i < 4 ? 40 : 90));
    meter.spoil();
    expect(meter.report(dynamicsPlan(s))).toBeNull();
  });

  it('la sessione riporta la dinamica nel risultato solo con la tastiera via cavo', () => {
    const run = (source: 'midi' | 'demo') => {
      const s = score();
      const clock = new ManualClock();
      const session = new PracticeSession(s, { clock, mode: 'wait', view: 'both', hands: 'R', bpm: 60 });
      session.start();
      buildSteps(s, 'R').forEach((step, i) => {
        clock.advance(400);
        session.handleNoteOn(step.midis[0], clock.now(), source, i < 4 ? 40 : i < 8 ? 95 : 50 + i * 4);
      });
      return session.result();
    };
    expect(run('midi')?.dynamics).toEqual({ ok: 2, total: 2 });
    expect(run('demo')?.dynamics).toBeUndefined();
    expect(new PracticeSession(score(), { clock: new ManualClock(), mode: 'wait', view: 'both', hands: 'R', bpm: 60 }).asksDynamics()).toBe(true);
  });
});
