import { describe, expect, it } from 'vitest';
import { loadPacks } from '../src/content/packs';
import type { AttemptResult, RetryPassage } from '../src/engine/types';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import type { Score } from '../src/music/model';
import { buildSteps } from '../src/music/timeline';
import type { PieceProgress } from '../src/storage/types';
import { buildScore } from '../src/content/dsl';
import { aidView, nextAid } from '../src/training/aids';
import { buildDaily, dueReviews } from '../src/training/daily';
import { calibrate, DYNAMICS, DYNAMICS_NOTES, judge } from '../src/training/dynamics';
import { afterEar, EAR_KINDS, earQuestion } from '../src/training/ear';
import { excerpt } from '../src/training/excerpt';
import { accompanimentScore, backingFor, measureChords, PATTERNS, PROGRESSIONS, songAccompaniment } from '../src/training/harmony';
import { learnStages, splitPhrases, stagePassed } from '../src/training/learn';
import { addMistakes, afterReview, DAY, dayStart, INTERVALS, isDue } from '../src/training/review';
import { Recorder, recordingEvents } from '../src/training/recorder';
import { rhythmMatches, rhythmPattern } from '../src/training/rhythm';
import { afterSight, MAX_SIGHT_LEVEL, sightPiece } from '../src/training/sight';
import { TECHNIQUE_KEYS, techniqueScore } from '../src/training/technique';

const NOW = new Date(2026, 11, 26, 18, 30).getTime();
const pieces = loadPacks().pieces;
const attacks = (s: Score) => buildSteps(s).filter((x) => !x.isRest).map((x) => [x.onset, x.midis]);

function result(p: Partial<AttemptResult> = {}): AttemptResult {
  return {
    mode: 'wait', hands: 'both', bpm: 80, loop: null, completed: true, durationMs: 1000, expectedNotes: 20, correctNotes: 20,
    wrongNotes: 0, missed: 0, onTime: 20, early: 0, late: 0, passes: 1, perMeasure: [], passages: [], view: 'both', demo: false, transposedBy: 0, ...p,
  };
}
const passage = (a: number, b: number, score = 3): RetryPassage => ({ startMeasure: a, endMeasure: b, fromNumber: a + 1, toNumber: b + 1, score, kind: 'pitch', suggestedBpm: 60, text: '' });
/** Lo spartito deve potersi scrivere e rileggere senza perdere attacchi. */
const writable = (s: Score) => expect(attacks(parseMusicXml(scoreToMusicXml(s)))).toEqual(attacks(s));

describe('ritaglio di un passaggio', () => {
  it('contiene esattamente gli attacchi di quelle battute, da zero', () => {
    for (const p of pieces.filter((x) => x.measures >= 6)) {
      const cut = excerpt(p.score, { start: 2, end: 4 });
      const from = p.score.measures[2].start;
      const inside = attacks(p.score).filter(([o]) => (o as number) >= from && (o as number) < p.score.measures[5].start);
      const got = attacks(cut).filter(([o]) => (o as number) > 0 || inside.some(([x]) => x === from));
      // Le terzine non cadono su numeri tondi: il confronto vale al milionesimo di quarto.
      const near = (x: number) => Math.round(x * 1e6) / 1e6;
      expect(got.map(([o]) => near(o as number))).toEqual(inside.map(([o]) => near((o as number) - from)));
      expect(cut.measures.map((m) => m.number)).toEqual([p.score.measures[2].number, p.score.measures[3].number, p.score.measures[4].number]);
      writable(cut);
    }
  });
  it('una nota legata da prima si risuona, e una che esce non resta appesa', () => {
    const s = buildScore({ title: 't', tempo: 60, rh: 'C4:w~ | C4:w | D4:w~ | D4:w' });
    const cut = excerpt(s, { start: 1, end: 2 });
    expect(attacks(cut)).toEqual([[0, [60]], [4, [62]]]);
    expect(cut.notes.every((n) => !n.tieStart && !n.tieStop)).toBe(true);
    expect(cut.notes.map((n) => n.soundingDuration)).toEqual([4, 4]);
  });
});

describe('impara a pezzi', () => {
  it('le frasi coprono tutto il brano, senza buchi, da una a quattro battute', () => {
    for (const p of pieces) {
      const ph = splitPhrases(p.score);
      expect(ph[0].start).toBe(0);
      expect(ph[ph.length - 1].end).toBe(p.measures - 1);
      ph.forEach((x, i) => {
        if (i) expect(x.start).toBe(ph[i - 1].end + 1);
        expect(x.end - x.start).toBeLessThan(4);
      });
    }
  });
  it('le tappe hanno id unici, note da suonare e finiscono senza aiuti', () => {
    for (const p of pieces) {
      const stages = learnStages(p.score, p.twoHands);
      expect(new Set(stages.map((s) => s.id)).size).toBe(stages.length);
      for (const s of stages) expect(buildSteps(excerpt(p.score, s.range), s.hands).some((x) => !x.isRest), `${p.title} ${s.id}`).toBe(true);
      expect(stages[stages.length - 1].aid).toBe(3);
    }
  });
  it('si passa con note quasi tutte giuste, e a tempo anche con il ritmo', () => {
    expect(stagePassed(result())).toBe(true);
    expect(stagePassed(result({ wrongNotes: 6 }))).toBe(false);
    expect(stagePassed(result({ completed: false }))).toBe(false);
    expect(stagePassed(result({ mode: 'timed', onTime: 8 }))).toBe(false);
  });
});

describe('aiuti che spariscono', () => {
  it('scendono dopo due prove sicure e tornano se ci sono molti errori', () => {
    expect(nextAid([result({ aid: 0 }), result({ aid: 0 })])?.level).toBe(1);
    expect(nextAid([result({ aid: 0 })])).toBeNull();
    expect(nextAid([result({ aid: 3 }), result({ aid: 3 })])).toBeNull();
    expect(nextAid([result({ aid: 2, wrongNotes: 10 })])?.level).toBe(1);
    expect(nextAid([result(), result()])).toBeNull();
  });
  it('con pochi aiuti e senza LED il tasto compare solo se ci si ferma', () => {
    expect(aidView(2, false)).toMatchObject({ highlight: false, hintWhenStuck: true });
    expect(aidView(2, true).hintWhenStuck).toBe(false);
    expect(aidView(3, true).leds).toBe(false);
  });
});

describe('ripasso mirato', () => {
  it('un errore torna domani, poi a intervalli crescenti, poi esce', () => {
    let items = addMistakes([], result({ passages: [passage(2, 3)] }), NOW);
    expect(items).toHaveLength(1);
    expect(isDue(items[0], NOW)).toBe(false);
    let now = NOW;
    for (let i = 0; i < INTERVALS.length; i++) {
      expect(items[0].dueAt).toBe(dayStart(now, INTERVALS[i]));
      now = items[0].dueAt + 8 * 3600e3;
      items = afterReview(items, items[0].id, result(), now);
    }
    expect(items).toEqual([]);
  });
  it('se va male riparte da capo; gli errori vicini si uniscono, le sviste singole no', () => {
    const [a] = addMistakes([], result({ passages: [passage(2, 3)] }), NOW);
    const later = afterReview([{ ...a, box: 3 }], a.id, result({ wrongNotes: 15 }), NOW + DAY);
    expect(later[0].box).toBe(0);
    expect(addMistakes([a], result({ passages: [passage(3, 4)] }), NOW)).toMatchObject([{ start: 2, end: 4 }]);
    expect(addMistakes([], result({ passages: [passage(1, 1, 1)] }), NOW)).toEqual([]);
    expect(addMistakes([], result({ passages: [passage(0, 1)] }), NOW, 8)).toMatchObject([{ start: 8, end: 9 }]);
  });
});

describe('sessione del giorno', () => {
  const progress = (id: string, p: Partial<PieceProgress>): PieceProgress => ({
    profileId: 'p', pieceId: id, attempts: 1, completedWait: false, completedTimed: false, bestCorrectRatio: null, lastBpm: null, lastHands: null,
    lastMode: null, lastView: null, transpositions: {}, handOverrides: null, lastPlayedAt: 1, ...p,
  });
  const base = { now: NOW, library: pieces, favorites: [], lesson: { id: 'l', title: 'Lezione' } };
  it('sta nel tempo scelto e non lascia fuori lo studio', () => {
    for (const minutes of [5, 10, 15, 20, 30]) {
      const items = buildDaily({ ...base, minutes, progress: [] });
      expect(items.reduce((s, i) => s + i.minutes, 0)).toBeLessThanOrEqual(minutes + 1);
      expect(items.some((i) => i.kind === 'new')).toBe(true);
    }
  });
  it('mette il ripasso quando c’è e continua un brano iniziato', () => {
    const list = [
      progress(pieces[0].id, { completedWait: true, reviews: [{ id: 'x', start: 0, end: 1, hands: 'both', bpm: 60, box: 0, dueAt: NOW - 1, lastAt: 0 }] }),
      progress(pieces[3].id, { learn: { done: ['a'] } }),
    ];
    const items = buildDaily({ ...base, minutes: 20, progress: list });
    expect(items.find((i) => i.kind === 'review')).toBeDefined();
    expect(items.find((i) => i.kind === 'new')?.target).toEqual({ type: 'learn', pieceId: pieces[3].id });
    expect(items.find((i) => i.kind === 'fun')?.target).toEqual({ type: 'piece', pieceId: pieces[0].id });
  });
  it('ignora i ripassi di brani eliminati o cambiati', () => {
    const r = { id: 'x', start: 0, end: 999, hands: 'both' as const, bpm: 60, box: 0, dueAt: 0, lastAt: 0 };
    expect(dueReviews([progress('non-esiste', { reviews: [r] }), progress(pieces[0].id, { reviews: [r] })], pieces, NOW)).toEqual([]);
  });
});

describe('lettura a prima vista', () => {
  it('frasi valide, varie e dentro una tastiera da 61 tasti a ogni livello', () => {
    for (let level = 1; level <= MAX_SIGHT_LEVEL; level++) {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 25; seed++) {
        const s = sightPiece(level, seed);
        writable(s);
        for (const n of s.notes) if (n.midi !== undefined) expect(n.midi).toBeGreaterThanOrEqual(36);
        for (const n of s.notes) if (n.midi !== undefined) expect(n.midi).toBeLessThanOrEqual(96);
        for (const m of s.measures) for (const st of s.staves) {
          const sum = s.notes.filter((n) => n.measureIndex === m.index && n.staff === st.staff).reduce((a, n) => a + n.duration, 0);
          expect(sum).toBeCloseTo(4, 5);
        }
        seen.add(JSON.stringify(attacks(s)));
      }
      expect(seen.size).toBeGreaterThan(20);
    }
    expect(attacks(sightPiece(3, 5))).toEqual(attacks(sightPiece(3, 5)));
  });
  it('sale dopo due letture buone, scende dopo due faticose', () => {
    const up = afterSight(afterSight({ level: 2, streak: 0 }, result()), result());
    expect(up).toEqual({ level: 3, streak: 0 });
    const bad = result({ wrongNotes: 15 });
    expect(afterSight(afterSight({ level: 1, streak: 0 }, bad), bad).level).toBe(1);
    expect(afterSight({ level: 2, streak: 1 }, result({ completed: false }))).toEqual({ level: 2, streak: 1 });
  });
});

describe('orecchio', () => {
  it('ogni domanda ha una risposta coerente con ciò che si sente', () => {
    for (const { kind } of EAR_KINDS) for (let l = 1; l <= 5; l++) for (let seed = 1; seed < 40; seed++) {
      const q = earQuestion(kind, l, seed);
      expect(q.play.flatMap((p) => p.midis).every((m) => m >= 48 && m <= 84)).toBe(true);
      if (kind === 'note') expect(q.answer).toEqual(q.play[1].midis);
      if (kind === 'echo') expect(q.answer).toEqual(q.play.flatMap((p) => p.midis));
      if (kind === 'higher') expect(q.correct).toBe(q.play[1].midis[0] > q.play[0].midis[0] ? 0 : 1);
      if (kind === 'chord') expect(q.choices![q.correct!]).toBe({ 7: q.play[0].midis.length === 4 ? 'Settima' : q.play[0].midis[1] - q.play[0].midis[0] === 4 ? 'Maggiore' : 'Minore', 6: 'Diminuito', 10: 'Settima' }[q.play[0].midis[q.play[0].midis.length - 1] - q.play[0].midis[0]]);
    }
  });
  it('il livello segue i risultati', () => {
    expect([afterEar(2, 5, 5), afterEar(2, 3, 5), afterEar(2, 1, 5), afterEar(1, 0, 5)]).toEqual([3, 2, 1, 1]);
  });
});

describe('tecnica', () => {
  const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
  const MINOR = [0, 2, 3, 5, 7, 8, 10, 12];
  it('le scale hanno gli intervalli giusti e una diteggiatura possibile', () => {
    for (const key of TECHNIQUE_KEYS) for (const hand of ['R', 'L'] as const) {
      const s = techniqueScore('scale', key, hand, 60);
      const up = s.notes.slice(0, 8);
      const tonic = up[0].midi!;
      expect(up.map((n) => n.midi! - tonic), key.id).toEqual(key.mode === 'major' ? MAJOR : MINOR);
      // Il pollice non va mai su un tasto nero.
      for (const n of s.notes) if (n.fingering === 1) expect([1, 3, 6, 8, 10]).not.toContain(n.midi! % 12);
      for (let i = 1; i < 8; i++) expect(up[i].fingering).not.toBe(up[i - 1].fingering);
      writable(s);
    }
  });
  it('accordi e arpeggi usano solo le note della triade', () => {
    for (const key of TECHNIQUE_KEYS) for (const kind of ['chords', 'arpeggio'] as const) {
      const s = techniqueScore(kind, key, 'both', 60);
      expect(new Set(s.notes.filter((n) => !n.rest).map((n) => n.midi! % 12)).size).toBe(3);
      writable(s);
    }
  });
});

describe('accordi e base', () => {
  it('riconosce gli accordi che ha scritto, in ogni tonalità e ritmo', () => {
    for (const g of PROGRESSIONS) for (const f of [-3, -1, 0, 1, 2]) for (const p of PATTERNS) {
      const { score, chords } = accompanimentScore(g.degrees, f, p.id, 80);
      expect(measureChords(score), `${g.id} ${f} ${p.id}`).toEqual(chords);
      writable(score);
      expect(score.notes.every((n) => n.midi === undefined || (n.midi >= 36 && n.midi <= 96))).toBe(true);
    }
  });
  it('la base resta dentro la battuta, in 4/4, 3/4 e 6/8', () => {
    for (const time of [[4, 4], [3, 4], [6, 8], [2, 4]] as Array<[number, number]>) {
      const len = (time[0] * 4) / time[1];
      const s = buildScore({ title: 't', tempo: 80, time, rh: len === 4 ? 'C4:w | G4:w' : len === 3 ? 'C4:h. | G4:h.' : 'C4:h | G4:h' });
      const ev = backingFor(s, measureChords(s), 1);
      expect(ev.length).toBeGreaterThan(3);
      for (const e of ev) {
        expect(e.beat).toBeGreaterThanOrEqual(len);
        expect(e.beat + (e.length ?? 0)).toBeLessThanOrEqual(len * 2);
      }
    }
  });
});

describe('dinamica e ritmo', () => {
  it('calibra sul tocco personale e giudica l’andamento', () => {
    expect(calibrate([60, 62, 61], [66, 68, 70])).toBeNull();
    const t = calibrate([35, 40, 38], [95, 100, 98])!;
    expect(t).toEqual({ soft: 38, loud: 98 });
    const v = (f: (i: number) => number) => Array.from({ length: DYNAMICS_NOTES }, (_, i) => 38 + 60 * f(i));
    const ideal: Record<string, (i: number) => number> = { soft: () => 0, loud: () => 1, even: () => 0.5, contrast: (i) => (i < 4 ? 0 : 1), crescendo: (i) => i / 7, diminuendo: (i) => 1 - i / 7 };
    for (const d of DYNAMICS) {
      expect(judge(d.kind, v(ideal[d.kind]), t).ok, d.kind).toBe(true);
      expect(judge(d.kind, v((i) => (i % 2 ? 1 : 0)), t).ok, d.kind).toBe(false);
    }
  });
  it('un ritmo vale a qualunque velocità, ma non con proporzioni sbagliate', () => {
    for (let seed = 1; seed < 30; seed++) {
      const p = rhythmPattern(1 + (seed % 4), seed);
      const taps = (unit: number) => p.map((_, i) => p.slice(0, i).reduce((a, b) => a + b, 0) * unit);
      expect(rhythmMatches(p, taps(400))).toBe(true);
      expect(rhythmMatches(p, taps(900))).toBe(true);
      expect(rhythmMatches(p, taps(500).slice(1))).toBe(false);
    }
    expect(rhythmMatches([1, 1, 2, 1], [0, 1000, 1500, 2500])).toBe(false);
  });
});

describe('accompagnare un brano', () => {
  it('stesse battute del brano, tema fedele, metri diversi e levare', () => {
    let made = 0;
    for (const p of pieces) for (const pat of PATTERNS) {
      const a = songAccompaniment(p.score, pat.id);
      if (!a) continue;
      made++;
      expect(a.score.measures.map((m) => m.start)).toEqual(p.score.measures.map((m) => m.start));
      expect(a.chords).toHaveLength(p.measures);
      expect(a.melody.length).toBeGreaterThan(0);
      writable(a.score);
    }
    expect(made).toBeGreaterThan(40);
    for (const [time, bar] of [[[3, 4], 'E4:h.'], [[6, 8], 'E4:q. G4:q.'], [[2, 4], 'E4:q C4:q']] as Array<[[number, number], string]>) {
      const s = buildScore({ title: 't', tempo: 90, time, pickup: 1, rh: `G4:q | ${bar} | ${bar}` });
      for (const pat of PATTERNS) {
        const a = songAccompaniment(s, pat.id)!;
        expect(a.score.measures.map((m) => m.start)).toEqual(s.measures.map((m) => m.start));
        expect(buildSteps(a.score)[0].isRest).toBe(true);
        writable(a.score);
      }
    }
    expect(songAccompaniment(buildScore({ title: 't', tempo: 90, time: [5, 4], rh: 'C4:w C4:q' }), 'held')).toBeNull();
  }, 20_000);
});

describe('registrazione', () => {
  it('parte dalla prima nota e conserva durata e forza', () => {
    const r = new Recorder();
    r.start();
    r.add({ type: 'noteOn', midi: 60, velocity: 40, timeMs: 5000 });
    r.add({ type: 'noteOff', midi: 60, velocity: 0, timeMs: 5500 });
    r.add({ type: 'noteOn', midi: 64, velocity: 100, timeMs: 6000 });
    const t = r.take(7000);
    expect(t).toEqual({ notes: [[0, 0.5, 60, 40], [1, 1, 64, 100]], durationSec: 2 });
    expect(recordingEvents(t)[1]).toEqual({ startSec: 1, durSec: 1, midi: 64, velocity: 100 });
  });
});
