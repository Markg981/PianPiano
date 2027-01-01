import { describe, expect, it } from 'vitest';
import { mergeRow } from '../src/account/merge';
import { buildScore } from '../src/content/dsl';
import { lessonTips } from '../src/content/instrument-tips';
import { LESSONS } from '../src/content/lessons';
import { loadPacks } from '../src/content/packs';
import { choiceFromName, choiceRange, DEFAULT_CHOICE, instrumentFromChoice, MAX_KEYS, MIN_KEYS } from '../src/instruments/choice';
import { adapted, blackGroups, fitScore, folded, foldMap, lessonFit, middleCOrdinal, moved, octaveShift, playableOn, soloOf, traitsOf } from '../src/instruments/fit';
import { INSTRUMENT_PRESETS } from '../src/instruments/presets';
import { applyCalibration, instrumentFromPreset, instrumentRange, type InstrumentProfile } from '../src/instruments/profile';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { checkRange } from '../src/music/range';
import { buildDaily } from '../src/training/daily';
import { ALL_LIGHTS, fitLights, fitMidis } from '../src/training/lights';

const preset = (id: string) => INSTRUMENT_PRESETS.find((p) => p.id === id)!;
const rangeOf = (id: string) => instrumentRange(preset(id));
const kinds = (id: string) => {
  const n = { whole: 0, octave: 0, hands: 0, fold: 0, screen: 0 };
  for (const l of LESSONS) n[lessonFit(l, rangeOf(id)).kind]++;
  return n;
};

describe('lezioni e numero di tasti', () => {
  it('da 49 tasti in su ogni lezione si suona com’è scritta', () => {
    for (const p of INSTRUMENT_PRESETS.filter((x) => x.keys >= 49)) expect(kinds(p.id), p.id).toEqual({ whole: LESSONS.length, octave: 0, hands: 0, fold: 0, screen: 0 });
  });
  it('sulle tastiere più piccole nessuna lezione resta senza tasti', () => {
    for (const p of INSTRUMENT_PRESETS.filter((x) => x.keys < 49)) expect(kinds(p.id), p.id).toMatchObject({ fold: 0, screen: 0 });
    expect(kinds('generic-37').octave).toBeGreaterThan(0);
    expect(kinds('generic-25').hands).toBeGreaterThan(0);
  });
  it('l’esercizio adattato sta nei tasti, lo spartito e la tonalità restano gli stessi', () => {
    for (const p of INSTRUMENT_PRESETS) {
      const range = instrumentRange(p);
      for (const l of LESSONS) for (const e of [l.exercise, l.check]) {
        if (e.kind !== 'play') continue;
        const score = buildScore(e.spec);
        const solo = soloOf(e.spec);
        const fit = fitScore(score, range, solo);
        const parts = fit.kind === 'hands' ? (['R', 'L'] as const).map((h) => ({ s: solo!(h), shift: fit.shifts[h] })) : [{ s: score, shift: fit.kind === 'octave' ? fit.shift : 0 }];
        for (const { s, shift } of parts) {
          expect(Math.abs(shift % 12)).toBe(0);
          const m = moved(s, shift);
          expect(checkRange(m, range).fits, `${p.id} ${l.id}`).toBe(true);
          expect(m.transposedBy).toBe(0);
          expect(m.key.fifths).toBe(s.key.fifths);
          expect(m.notes.map((n) => [n.id, n.onset])).toEqual(s.notes.map((n) => [n.id, n.onset]));
          if (fit.kind === 'hands') expect(scoreToMusicXml(s)).toContain('<note');
        }
      }
    }
  });
  it('sceglie lo spostamento più piccolo, solo di ottave', () => {
    const r = { lowest: 53, highest: 84 };
    expect(octaveShift([60, 67], r)).toBe(0);
    expect(octaveShift([48, 55], r)).toBe(12);
    expect(octaveShift([36, 43], r)).toBe(24);
    expect(octaveShift([48, 86], r)).toBeNull();
  });
  it('ogni brano della libreria sta in 61 tasti, non in 49', () => {
    const pieces = loadPacks().pieces;
    expect(pieces.every((p) => playableOn(p, rangeOf('generic-61')))).toBe(true);
    const out = pieces.filter((p) => !playableOn(p, rangeOf('generic-49')));
    expect(out.length).toBeGreaterThan(0);
    const daily = buildDaily({ now: 0, library: out.slice(0, 1).concat(pieces.filter((p) => !out.includes(p)).slice(0, 1)), progress: [], favorites: [], lesson: null, minutes: 30, playable: (p) => !out.includes(p) });
    expect(daily.some((i) => 'pieceId' in i.target && i.target.pieceId === out[0].id)).toBe(false);
  });
  it('anche le lezioni con le luci restano sui tasti che ci sono', () => {
    for (const p of INSTRUMENT_PRESETS) {
      const range = instrumentRange(p);
      for (const e of ALL_LIGHTS) {
        if (e.kind !== 'drill') continue;
        const rounds = e.rounds(7, range);
        for (const r of fitLights(rounds, range).rounds) for (const k of r.keys) expect(k.midi >= range.lowest && k.midi <= range.highest, `${p.id} ${e.id} ${k.midi}`).toBe(true);
      }
    }
  });
});

describe('qualunque marca, qualunque numero di tasti', () => {
  const keys = Array.from({ length: MAX_KEYS - MIN_KEYS + 1 }, (_, i) => MIN_KEYS + i);
  it('ogni numero di tasti e ogni primo tasto danno una tastiera possibile con il Do centrale', () => {
    for (const n of keys) for (const first of [null, 0, 2, 4, 5, 7, 9, 11]) {
      const r = choiceRange({ keys: n, first });
      expect(r.highest - r.lowest + 1).toBe(n);
      expect(r.lowest).toBeGreaterThanOrEqual(0);
      expect(r.highest).toBeLessThanOrEqual(127);
      expect(r.lowest <= 60 && r.highest >= 60, `${n} ${first}`).toBe(true);
      if (first !== null) expect(r.lowest % 12).toBe(first);
    }
    expect([25, 44, 49, 61, 76, 88, 108].map((n) => choiceRange({ keys: n, first: null }).lowest)).toEqual([48, 41, 36, 36, 28, 21, 12]);
  });
  it('su ogni estensione ogni nota di ogni lezione ha un tasto vero', () => {
    const plays = LESSONS.flatMap((l) => [l.exercise, l.check]).flatMap((e) => (e.kind === 'play' ? [{ score: buildScore(e.spec), solo: soloOf(e.spec) }] : []));
    for (const n of keys) for (const first of [null, 0, 4, 5, 9]) {
      const range = choiceRange({ keys: n, first });
      for (const { score, solo } of plays) {
        const fit = fitScore(score, range, solo);
        const hands = fit.kind === 'hands' ? fit.shifts : null;
        const parts = hands ? (['R', 'L'] as const).map((h) => moved(solo!(h), hands[h])) : fit.kind === 'fold' ? (fit.hands ? (['R', 'L'] as const).map((h) => folded(solo!(h), range)) : [folded(score, range)]) : [moved(score, fit.kind === 'octave' ? fit.shift : 0)];
        for (const p of parts) expect(checkRange(p, range).fits, `${n} ${first}`).toBe(true);
      }
      for (const l of LESSONS) expect(lessonFit(l, range).kind, `${n} ${first} ${l.id}`).not.toBe('screen');
      for (const e of ALL_LIGHTS) {
        if (e.kind !== 'drill') continue;
        for (const r of fitLights(e.rounds(3, range), range).rounds) for (const k of r.keys) expect(k.midi >= range.lowest && k.midi <= range.highest, `${n} ${e.id}`).toBe(true);
      }
    }
  }, 120_000);
  it('anche i brani: stesse note, al massimo in un’altra ottava, e lo spartito resta scritto com’era', () => {
    for (const keysOf of [13, 20, 25, 32, 44, 49]) {
      const range = choiceRange({ keys: keysOf, first: null });
      for (const p of loadPacks().pieces) {
        const a = adapted(p.score, range);
        expect(checkRange(a.play, range).fits, `${keysOf} ${p.id}`).toBe(true);
        if (a.fit.kind !== 'whole') expect(a.written).toBe(p.score);
        a.play.notes.forEach((m, i) => {
          const was = p.score.notes[i];
          if (m.midi !== undefined && was.midi !== undefined) expect(Math.abs(m.midi - was.midi) % 12).toBe(0);
          expect(m.onset).toEqual(was.onset);
        });
      }
    }
  });
  it('sposta solo le note che mancano', () => {
    const to = foldMap([48, 60, 64, 67], { lowest: 60, highest: 72 });
    expect([48, 60, 64, 67].map(to)).toEqual([60, 60, 64, 67]);
    expect(fitMidis([48, 50], { lowest: 60, highest: 84 })).toEqual([60, 62]);
  });
  it('un modello conosciuto riempie i dati, uno sconosciuto va bene lo stesso', () => {
    const psr = choiceFromName('Yamaha PSR-E383', DEFAULT_CHOICE);
    expect(instrumentFromChoice(psr, 'p')).toMatchObject({ presetId: 'yamaha-psr-e383', lowest: 36, highest: 96, action: 'light' });
    expect(choiceFromName('Yamaha PSR-E383!', { ...psr, keys: 76 }).keys).toBe(76);
    expect(instrumentFromChoice({ ...psr, keys: 76 }, 'p').presetId).toBeNull();
    const other = instrumentFromChoice({ ...choiceFromName('Casio CT-S1', DEFAULT_CHOICE), keys: 61, action: 'semi', touch: true, pedal: false }, 'p', 7);
    expect(other).toMatchObject({ name: 'Casio CT-S1', presetId: null, lowest: 36, action: 'semi', traitsAt: 7 });
    expect(instrumentFromChoice(DEFAULT_CHOICE, 'p')).toMatchObject({ name: 'Tastiera da 61 tasti' });
  });
});

describe('lezioni e tipo di tastiera', () => {
  const psr = instrumentFromPreset(preset('yamaha-psr-e383'), 'p', 5);
  const range = instrumentRange(psr);
  it('il modello conosciuto porta tipo, tocco e pedale; il generico non inventa', () => {
    expect(traitsOf(psr, range)).toEqual({ action: 'light', touch: true, pedal: false, keys: 61, known: true });
    expect(traitsOf(instrumentFromPreset(preset('generic-61'), 'p'), range).known).toBe(false);
    expect(traitsOf(null, range).known).toBe(false);
  });
  it('dove sono il Do centrale e i gruppi di neri', () => {
    expect(['generic-25', 'generic-49', 'generic-61', 'generic-76', 'generic-88'].map((id) => middleCOrdinal(rangeOf(id)))).toEqual([2, 3, 3, 3, 4]);
    expect(blackGroups(rangeOf('generic-61'))).toEqual({ two: 5, three: 5 });
    expect(blackGroups(rangeOf('generic-88'))).toEqual({ two: 7, three: 7 });
    expect(lessonTips('u1-trovare-do', traitsOf(psr, range), range)[0]).toContain('numero 3');
  });
  it('i consigli seguono il tipo e tacciono se non si conosce', () => {
    const tip = (id: string, patch: Partial<InstrumentProfile>) => lessonTips(id, traitsOf({ ...psr, ...patch }, range), range).join(' ');
    expect(tip('u2-mano-destra', {})).toContain('leggeri');
    expect(tip('u2-mano-destra', { action: 'acoustic' })).toContain('peso');
    expect(tip('u2-mano-destra', { action: 'semi' })).toContain('semipesati');
    expect(tip('u13-legato', { action: 'organ' })).toContain('organo');
    expect(tip('u28-piano-e-forte', { action: 'organ', touch: undefined })).toContain('stessa forza');
    expect(tip('u28-piano-e-forte', { touch: false })).toContain('stessa forza');
    expect(tip('u28-piano-e-forte', {})).toContain('Touch');
    expect(tip('u26-nota-tenuta', {})).toBe('');
    expect(tip('u26-nota-tenuta', { pedal: true })).toContain('pedale');
    expect(tip('u2-mano-destra', { action: undefined })).toBe('');
  });
  it('i consigli si riferiscono a lezioni che esistono', () => {
    const ids = new Set(LESSONS.map((l) => l.id));
    for (const id of ['u1-gruppi-neri', 'u1-trovare-do', 'u2-mano-destra', 'u2-mano-sinistra', 'u13-legato', 'u25-lega-e-stacca', 'u28-piano-e-forte', 'u28-crescendo', 'u25-canta-la-sinistra', 'u16-basso-albertino', 'u16-accordo-spezzato', 'u26-nota-tenuta', 'u29-arpeggio']) expect(ids.has(id), id).toBe(true);
  });
  it('ricalibrare non perde il tipo, e tra due dispositivi vale l’ultima scelta', () => {
    const cal = applyCalibration({ ...psr, pedal: true }, { lowest: 36, highest: 96, middleC: 60, keys: 61, middleCOffset: 0, by: 'midi' }, 50);
    expect(cal).toMatchObject({ action: 'light', pedal: true, calibratedAt: 50 });
    const phone = { ...psr, pedal: true, traitsAt: 90 };
    const row = (x: InstrumentProfile) => x as unknown as Parameters<typeof mergeRow>[1];
    for (const merged of [mergeRow('instruments', row(cal), row(phone)), mergeRow('instruments', row(phone), row({ ...cal, pedal: false }))]) expect(merged).toMatchObject({ calibratedAt: 50, pedal: true, traitsAt: 90 });
  });
});
