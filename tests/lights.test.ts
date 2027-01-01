import { describe, expect, it } from 'vitest';
import { mergeProfiles } from '../src/account/merge';
import { approachFrame, defaultLedSettings, ledsForKey } from '../src/leds/frame';
import { isBlackKey } from '../src/music/pitch';
import type { LearnerProfile } from '../src/storage/types';
import { buildDaily } from '../src/training/daily';
import { ALL_LIGHTS, BeatDrill, BEAT_LAPS, FADE_STEPS, KID_LIGHTS, LIGHT_UNITS, LightDrill, lightsPassed, lightStars, nextLight, shuffled, type LightRound } from '../src/training/lights';

const RANGE = { lowest: 36, highest: 96 };
const LED = defaultLedSettings(RANGE);
const one = (...midis: number[]): LightRound[] => midis.map((midi) => ({ keys: [{ midi, hand: 'R' }] }));
const chord = (...midis: number[]): LightRound => ({ together: true, keys: midis.map((midi) => ({ midi, hand: 'R' })) });
const lit = (d: LightDrill, t: number) => {
  d.tick(t);
  return d.view(t).lit.map((k) => k.midi);
};

describe('percorso con le luci: le tappe', () => {
  it('ha identificatori unici e finisce senza luci', () => {
    const ids = [...ALL_LIGHTS, ...KID_LIGHTS].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const last = ALL_LIGHTS[ALL_LIGHTS.length - 1];
    expect(last.kind === 'piece' && last.lights).toBe('none');
    expect(LIGHT_UNITS).toHaveLength(8);
  });
  it('genera solo tasti della PSR-E383, mai due volte di fila lo stesso', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const e of ALL_LIGHTS) {
        if (e.kind !== 'drill') continue;
        const rounds = e.rounds(seed, RANGE);
        expect(rounds.length).toBeGreaterThan(1);
        for (const r of rounds) for (const k of r.keys) expect(ledsForKey(k.midi, RANGE, LED).length).toBeGreaterThan(0);
        // Sul pentagramma a una nota si disegnano solo i tasti bianchi.
        if (e.cue === 'staff') expect(rounds.every((r) => r.keys.length === 1 && !isBlackKey(r.keys[0].midi))).toBe(true);
        const flat = rounds.filter((r) => !r.together).flatMap((r) => r.keys.map((k) => k.midi));
        if (e.cue === 'name' || e.cue === 'staff') expect(flat.some((m, i) => i > 0 && m === flat[i - 1])).toBe(false);
      }
      for (const g of KID_LIGHTS) for (const r of g.rounds(seed)) for (const k of r.keys) expect(k.midi >= 60 && k.midi <= 72 && !isBlackKey(k.midi)).toBe(true);
    }
  });
  it('passa da tutti i tasti del gruppo', () => {
    const pool = one(60, 62, 64, 65, 67).map((r) => r.keys[0]);
    for (let seed = 1; seed < 200; seed++) expect(new Set(shuffled(pool, 12, seed).map((k) => k.midi)).size).toBe(5);
  });
  it('propone il primo esercizio sotto le due stelle', () => {
    expect(nextLight(undefined)?.id).toBe('luce-1');
    expect(nextLight({ 'luce-1': 2, 'luce-2': 1 })?.id).toBe('luce-2');
    const all = Object.fromEntries(ALL_LIGHTS.map((e) => [e.id, 3]));
    expect(nextLight(all)).toBeNull();
    // I giochi dei bambini non contano nel percorso dei grandi.
    expect(lightsPassed({ 'luce-1': 3, 'k-luce-1': 3 })).toBe(1);
  });
  it('dà le stelle secondo le note trovate da soli', () => {
    expect([10, 8, 6, 5, 0].map((alone) => lightStars({ asked: 10, alone }))).toEqual([3, 2, 2, 1, 1]);
  });
});

describe('percorso con le luci: gli esercizi', () => {
  it('luce accesa da subito, con la prossima tenue', () => {
    const d = new LightDrill(one(60, 64), 'on', 0);
    expect(d.view(0).next.map((k) => k.midi)).toEqual([64]);
    expect(lit(d, 0)).toEqual([60]);
    d.noteOn(60, 100);
    expect(d.view(100).phase).toBe('ok');
    expect(lit(d, 500)).toEqual([64]);
    d.noteOn(62, 600);
    expect(d.view(600).wrong).toBe(62);
    d.noteOn(64, 700);
    d.tick(1500);
    expect(d.view(1500)).toMatchObject({ phase: 'done', outcome: { asked: 2, alone: 1 } });
  });
  it('luce in ritardo: aspetta di più a chi la batte, torna prima a chi sbaglia', () => {
    const d = new LightDrill(one(60, 62, 64, 65, 67), 'fade', 0);
    expect(lit(d, FADE_STEPS[0] - 1)).toEqual([]);
    d.noteOn(60, FADE_STEPS[0] - 1);
    let t = 1000;
    d.tick(t);
    d.noteOn(62, t + 100);
    expect(d.view(t + 100).wait).toBe(1);
    t = 2000;
    d.tick(t);
    d.noteOn(60, t + 10);
    expect(d.view(t + 10).wait).toBe(0);
    expect(lit(d, t + FADE_STEPS[0])).toEqual([64]);
    d.noteOn(64, t + 700);
    // Trovata solo dopo la luce: non conta come trovata da soli.
    expect(d.view(t + 700).outcome.alone).toBe(2);
  });
  it('memoria: mostra, si spegne, aiuta solo se serve', () => {
    const d = new LightDrill([{ keys: [...one(60, 64, 67)].map((r) => r.keys[0]) }], 'recall', 0);
    expect(lit(d, 100)).toEqual([60]);
    d.noteOn(67, 200);
    expect(d.view(200).wrong).toBeNull();
    expect(lit(d, 900)).toEqual([64]);
    expect(lit(d, 2500)).toEqual([]);
    d.noteOn(60, 2600);
    d.noteOn(65, 2700);
    expect(lit(d, 2800)).toEqual([]);
    d.noteOn(62, 2900);
    expect(lit(d, 3000)).toEqual([64]);
    d.noteOn(64, 3100);
    d.noteOn(67, 3200);
    expect(d.view(3200)).toMatchObject({ phase: 'ok', outcome: { alone: 0 } });
  });
  it('rivedere la frase non la fa valere come ricordata', () => {
    const d = new LightDrill([{ keys: one(60, 62).map((r) => r.keys[0]) }], 'recall', 0);
    d.tick(1700);
    d.again(1800);
    expect(d.view(1800).phase).toBe('show');
    d.tick(3500);
    d.noteOn(60, 3600);
    d.noteOn(62, 3700);
    expect(d.view(3700).outcome.alone).toBe(0);
  });
  it('accordo: le note valgono solo insieme', () => {
    const d = new LightDrill([chord(60, 64, 67)], 'on', 0);
    d.noteOn(60, 100);
    d.noteOn(64, 150);
    expect(lit(d, 160)).toEqual([67]);
    expect(lit(d, 2000)).toEqual([60, 64, 67]);
    d.noteOn(67, 2100);
    d.noteOn(60, 2110);
    d.noteOn(64, 2120);
    expect(d.view(2120).phase).toBe('ok');
  });
  it('in qualunque ottava solo quando si chiede il nome', () => {
    const exact = new LightDrill(one(60), 'on', 0);
    exact.noteOn(48, 10);
    expect(exact.view(10).wrong).toBe(48);
    const any = new LightDrill(one(60), 'fade', 0, { anyOctave: true });
    any.noteOn(48, 10);
    expect(any.view(10).phase).toBe('ok');
  });
});

describe('percorso con le luci: a tempo', () => {
  const keys = one(60, 62, 64, 65).map((r) => r.keys[0]);
  it('le luci si uniscono sul battito, poi spariscono un giro alla volta', () => {
    const d = new BeatDrill(keys, 60, 0);
    expect(d.view(3500)).toMatchObject({ target: { midi: 60 }, on: false, lap: 0 });
    expect(d.view(3500).distance).toBeCloseTo(0.5);
    expect(d.view(4050)).toMatchObject({ target: { midi: 60 }, on: true });
    // Secondo giro: nessun preavviso. Terzo: soltanto il primo tasto.
    expect(d.view(4000 + 4500).target).toBeNull();
    expect(d.view(4000 + 5050)).toMatchObject({ target: { midi: 62 }, on: true });
    expect(d.view(4000 + 8050).target).toMatchObject({ midi: 60 });
    expect(d.view(4000 + 9050).target).toBeNull();
    expect(d.view(4000 + 12600).done).toBe(true);
  });
  it('conta le note puntuali, toglie quelle in più e dice la tendenza', () => {
    const d = new BeatDrill(keys, 60, 0, 30);
    for (let b = 0; b < keys.length * BEAT_LAPS; b++) d.noteOn(keys[b % 4].midi, d.timeOf(b) + 30 + 80);
    expect(d.outcome()).toEqual({ asked: 12, alone: 12 });
    expect(d.lean()).toBe(80);
    d.noteOn(71, d.timeOf(3));
    expect(d.outcome().alone).toBe(11);
  });
  it('una nota troppo lontana dal battito non è a tempo', () => {
    const d = new BeatDrill(keys, 60, 0);
    d.noteOn(60, d.timeOf(0) - 300);
    expect(d.hits[0].off).toBe(-300);
    expect(d.outcome().alone).toBe(0);
  });
  it('i due punti si avvicinano da entrambi i lati, anche con la striscia girata', () => {
    for (const s of [LED, { ...LED, lowLed: LED.highLed, highLed: LED.lowLed }]) {
      const key = { midi: 60, hand: 'L' as const };
      const own = ledsForKey(60, RANGE, s);
      const far = approachFrame(key, 1, false, RANGE, s).map((p) => p[0]);
      const near = approachFrame(key, 0.3, false, RANGE, s).map((p) => p[0]);
      expect(far).toHaveLength(own.length + 2);
      expect(far[far.length - 1] - far[0]).toBeGreaterThan(near[near.length - 1] - near[0]);
      expect(approachFrame(key, 0, true, RANGE, s).map((p) => p[0])).toEqual(own);
    }
    expect(approachFrame(null, 1, false, RANGE, LED)).toEqual([]);
  });
});

it('taratura di partenza usata dalle prove nel browser', () => {
  expect([60, 62, 64, 65, 67].map((m) => ledsForKey(m, RANGE, LED))).toEqual([[48, 49], [51, 52], [55, 56], [58, 59], [61, 62]]);
});

describe('percorso con le luci: nel resto dell’app', () => {
  it('entra nella sessione del giorno solo per chi usa la striscia', () => {
    const base = { now: 0, library: [], progress: [], favorites: [], lesson: null, minutes: 20 };
    expect(buildDaily(base).some((i) => i.kind === 'lights')).toBe(false);
    expect(buildDaily({ ...base, light: { title: 'X' } }).find((i) => i.kind === 'lights')?.target).toEqual({ type: 'lights' });
  });
  it('le stelle di due dispositivi si sommano al meglio', () => {
    const p = (updatedAt: number, lights: Record<string, number>) => ({ id: 'p', updatedAt, createdAt: 1, training: { lights } }) as unknown as LearnerProfile;
    expect(mergeProfiles(p(1, { a: 3, b: 1 }), p(2, { a: 1, c: 2 })).training?.lights).toEqual({ a: 3, b: 1, c: 2 });
  });
});
