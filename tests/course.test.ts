import { describe, expect, it } from 'vitest';
import { AGE_ORDER, AGE_PLANS, lessonBpm, usesKidShell } from '../src/course/ages';
import {
  EMPTY_COURSE, foldToKidRange, isDone, JOURNEYS, nextStage, stageStatuses, starsFromMisses, starsFromResult, totalStars, withStars,
  type CourseState,
} from '../src/course/journey';
import { awardStickers, kidFacts, kidStickers, milestones, nearestMilestone, reachMilestones, studyFacts, type StudyFacts, type StudyInput } from '../src/course/rewards';
import { findLesson, LESSONS } from '../src/content/lessons';
import { loadPacks } from '../src/content/packs';
import { SESSION_DEFAULTS } from '../src/config';
import type { AttemptResult } from '../src/engine/types';
import type { AttemptRecord, PieceProgress } from '../src/storage/types';
import { pickVoice, VOICE_RATES } from '../src/ui/kid/voice';
import { buildSteps } from '../src/music/timeline';
import { validateBackup } from '../src/storage/backup';
import { createProfile } from '../src/storage/repository';

const NONE = new Set<string>();
const library = new Map(loadPacks().pieces.map((p) => [p.id, p]));

function result(p: Partial<AttemptResult> = {}): AttemptResult {
  return {
    mode: 'wait', hands: 'both', bpm: 80, loop: null, completed: true, durationMs: 1000, expectedNotes: 20, correctNotes: 20,
    wrongNotes: 0, missed: 0, onTime: 20, early: 0, late: 0, passes: 1, perMeasure: [], passages: [], view: 'both', demo: false, transposedBy: 0, ...p,
  };
}

describe('fasce d’età', () => {
  it('ogni fascia ha un piano, una durata e un viaggio; i piccoli hanno sessioni più brevi', () => {
    for (const band of AGE_ORDER) {
      expect(AGE_PLANS[band].minutes).toBe(SESSION_DEFAULTS[band]);
      expect(JOURNEYS[AGE_PLANS[band].journey]).toBeDefined();
    }
    expect(AGE_ORDER.map((b) => AGE_PLANS[b].minutes)).toEqual([5, 10, 15, 20]);
    expect(AGE_PLANS.little.reads).toBe(false);
    expect(lessonBpm(72, 'adult')).toBe(72);
    expect(lessonBpm(72, 'child')).toBeLessThan(72);
  });
  it('il viaggio dei bambini segue l’età, ma la scelta dei grandi prevale', () => {
    expect(usesKidShell({ ageBand: 'little' })).toBe(true);
    expect(usesKidShell({ ageBand: 'child' })).toBe(true);
    expect(usesKidShell({ ageBand: 'teen' })).toBe(false);
    expect(usesKidShell({ ageBand: 'adult' })).toBe(false);
    expect(usesKidShell({ ageBand: 'child', kidMode: false })).toBe(false);
    expect(usesKidShell({ ageBand: 'adult', kidMode: true })).toBe(true);
  });
  it('un profilo di 4–6 anni si crea, ha 5 minuti e passa il controllo delle copie', () => {
    const p = createProfile({ name: 'Leo', ageBand: 'little', experience: 'none', goal: 'songs' });
    expect(p.minutesPerSession).toBe(5);
    const backup = { format: 'pianova-export', schemaVersion: 1, exportedAt: '', profiles: [p], instruments: [], lessonProgress: [], pieceProgress: [], attempts: [], importedPieces: [] };
    expect(validateBackup(backup).ok).toBe(true);
  });
});

describe('viaggio dei bambini', () => {
  it('ogni tappa ha un id unico, una nota sulla mappa e contenuti che esistono', () => {
    for (const j of Object.values(JOURNEYS)) {
      const ids = j.stages.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(j.melody).toHaveLength(j.stages.length);
      expect(j.melody.every((m) => m >= 60 && m <= 72 && [0, 2, 4, 5, 7, 9, 11].includes(m % 12))).toBe(true);
      expect(j.melody[j.melody.length - 1]).toBe(60);
      j.worlds.forEach((_, w) => expect(j.stages.filter((s) => s.world === w).length, `${j.band} mondo ${w + 1}`).toBeGreaterThanOrEqual(4));
      for (const s of j.stages) {
        expect(s.say.length, s.id).toBeGreaterThan(8);
        const a = s.activity;
        if (a.kind === 'lesson') expect(findLesson(a.lessonId), s.id).not.toBeNull();
        if (a.kind === 'song' || a.kind === 'piece') {
          const piece = library.get(a.pieceId);
          expect(piece, s.id).toBeDefined();
          // Con i tasti che si accendono la melodia deve stare negli otto tasti, cambiando al più l'ottava.
          const notes = buildSteps(piece!.score, piece!.twoHands ? 'R' : 'both').filter((x) => !x.isRest).map((x) => foldToKidRange(x.midis[x.midis.length - 1]));
          expect(notes.length, s.id).toBeGreaterThan(8);
        }
        if (a.kind === 'find') for (const r of a.rounds) expect(Boolean(r.pcs?.length) !== Boolean(r.zone), s.id).toBe(true);
        if (a.kind === 'echo') expect(a.length[0] <= a.length[1] && a.pool.length >= 2 && a.pool.every((m) => m >= 60 && m <= 72), s.id).toBe(true);
        if (a.kind === 'read') expect(a.pool.every((m) => m >= 60 && m <= 72) && a.named <= a.rounds, s.id).toBe(true);
        if (a.kind === 'updown') expect(a.gaps.every((g) => g >= 1 && g <= 12), s.id).toBe(true);
      }
    }
  });
  it('i piccoli non incontrano lezioni da leggere; i bambini le fanno tutte', () => {
    expect(JOURNEYS.little.stages.some((s) => ['lesson', 'piece'].includes(s.activity.kind))).toBe(false);
    // Le note sul rigo arrivano solo in fondo, come ponte verso il viaggio dei più grandi: mai nei primi sei mondi.
    const firstRead = JOURNEYS.little.stages.findIndex((s) => s.activity.kind === 'read');
    expect(JOURNEYS.little.stages[firstRead].world).toBeGreaterThanOrEqual(6);
    // Ogni mondo nuovo ha un momento in cui si inventa: non solo ripetere.
    expect(JOURNEYS.little.stages.filter((s) => s.activity.kind === 'free').length).toBeGreaterThanOrEqual(3);
    expect(JOURNEYS.child.stages.filter((s) => s.activity.kind === 'free').length).toBeGreaterThanOrEqual(2);
    const lessons = JOURNEYS.child.stages.flatMap((s) => (s.activity.kind === 'lesson' ? [s.activity.lessonId] : []));
    expect(lessons).toEqual(LESSONS.map((l) => l.id));
    for (const j of Object.values(JOURNEYS)) expect(j.stages[j.stages.length - 1].activity.kind).toBe('concert');
  });
  it('si apre una tappa alla volta; i grandi possono sbloccarle tutte', () => {
    const j = JOURNEYS.little;
    let state: CourseState = EMPTY_COURSE;
    expect(stageStatuses(j, state, NONE).slice(0, 3)).toEqual(['open', 'locked', 'locked']);
    expect(nextStage(j, state, NONE)?.id).toBe(j.stages[0].id);
    state = withStars(state, j.stages[0].id, 2);
    expect(stageStatuses(j, state, NONE).slice(0, 3)).toEqual(['done', 'open', 'locked']);
    expect(stageStatuses(j, { ...state, openAll: true }, NONE).filter((s) => s === 'locked')).toEqual([]);
    for (const s of j.stages) state = withStars(state, s.id, 3);
    expect(nextStage(j, state, NONE)).toBeNull();
    expect(totalStars(j, state, NONE)).toBe(j.stages.length * 3);
  });
  it('le stelle non scendono rifacendo peggio, e una lezione fatta nell’app completa vale', () => {
    let state = withStars(EMPTY_COURSE, 'x', 3);
    state = withStars(state, 'x', 1);
    expect(state.stars.x).toBe(3);
    const j = JOURNEYS.child;
    const stage = j.stages.find((s) => s.activity.kind === 'lesson')!;
    expect(isDone(stage, EMPTY_COURSE, NONE)).toBe(false);
    expect(isDone(stage, EMPTY_COURSE, new Set(['u1-gruppi-neri']))).toBe(true);
    expect(totalStars(j, EMPTY_COURSE, new Set(['u1-gruppi-neri']))).toBe(1);
  });
  it('stelle: chi arriva in fondo ne ha sempre almeno una', () => {
    expect([starsFromMisses(0, 5), starsFromMisses(1, 5), starsFromMisses(3, 5), starsFromMisses(9, 5)]).toEqual([3, 3, 2, 1]);
    expect(starsFromResult(result())).toBe(3);
    expect(starsFromResult(result({ wrongNotes: 4 }))).toBe(2);
    expect(starsFromResult(result({ wrongNotes: 12 }))).toBe(1);
    expect(starsFromResult(result({ mode: 'timed', correctNotes: 19, onTime: 16 }))).toBe(3);
    expect(starsFromResult(result({ mode: 'timed', correctNotes: 15, onTime: 5 }))).toBe(2);
    expect(starsFromResult(result({ mode: 'timed', correctNotes: 8 }))).toBe(1);
  });
  it('le note fuori dagli otto tasti cambiano solo ottava', () => {
    expect([55, 60, 72, 74, 48].map(foldToKidRange)).toEqual([67, 60, 72, 62, 60]);
  });
});

describe('figurine', () => {
  it('tutte si possono vincere finendo il viaggio, e nessuna si vince due volte', () => {
    for (const j of Object.values(JOURNEYS)) {
      let state: CourseState = { ...EMPTY_COURSE, concerts: 1 };
      const days = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
      expect(awardStickers(j, EMPTY_COURSE, kidFacts(j, EMPTY_COURSE, NONE, []), 1).fresh).toEqual([]);
      state = withStars(state, j.stages[0].id, 3);
      const first = awardStickers(j, state, kidFacts(j, state, NONE, ['a']), 5);
      expect(first.fresh.map((s) => s.id)).toEqual(expect.arrayContaining(['start', 'perfect']));
      state = first.state;
      expect(awardStickers(j, state, kidFacts(j, state, NONE, ['a']), 6).fresh).toEqual([]);
      for (const s of j.stages) state = withStars(state, s.id, 3);
      const all = awardStickers(j, state, kidFacts(j, state, NONE, days), 9);
      const album = kidStickers(j);
      expect(Object.keys(all.state.stickers).sort()).toEqual(album.map((s) => s.id).sort());
      expect(all.state.stickers.start).toBe(5);
      expect(new Set(album.map((s) => s.id)).size).toBe(album.length);
      expect(album.filter((s) => s.art === 'world')).toHaveLength(j.worlds.length);
    }
  });
  it('contano i giorni diversi, non quelli di fila', () => {
    const j = JOURNEYS.little;
    const f = kidFacts(j, EMPTY_COURSE, NONE, ['2026-12-01', '2026-12-09', '2026-12-25', '2026-12-25']);
    expect(f.days).toBe(3);
    expect(awardStickers(j, EMPTY_COURSE, f, 1).fresh.map((s) => s.id)).toEqual(['days-3']);
  });
});

describe('traguardi di ragazzi e adulti', () => {
  const zero: StudyFacts = { lessons: 0, lessonsTotal: 14, pieces: 0, piecesTimed: 0, twoHandsTimed: false, noAids: false, days: 0, recordings: 0, sightLevel: 1, techniqueBpm: 0 };
  it('all’inizio nessuno è raggiunto e quelli a più passi dicono dove sei', () => {
    const list = milestones(zero);
    expect(list.some((m) => m.done)).toBe(false);
    expect(new Set(list.map((m) => m.id)).size).toBe(list.length);
    expect(milestones({ ...zero, lessons: 3 }).find((m) => m.id === 'lessons-half')).toMatchObject({ done: false, progress: '3 di 4' });
  });
  it('si raggiungono con i fatti', () => {
    const list = milestones({ lessons: 14, lessonsTotal: 14, pieces: 6, piecesTimed: 5, twoHandsTimed: true, noAids: true, days: 30, recordings: 2, sightLevel: 4, techniqueBpm: 104 });
    expect(list.every((m) => m.done && m.progress === undefined)).toBe(true);
  });
  it('il più vicino è quello a cui manca meno; a parità, il primo dell’elenco', () => {
    expect(nearestMilestone(milestones(zero))?.id).toBe('lesson-1');
    expect(nearestMilestone(milestones({ ...zero, lessons: 1, pieces: 1, piecesTimed: 4, days: 2 }))?.id).toBe('timed-5');
    expect(nearestMilestone(milestones({ lessons: 14, lessonsTotal: 14, pieces: 6, piecesTimed: 5, twoHandsTimed: true, noAids: true, days: 30, recordings: 2, sightLevel: 4, techniqueBpm: 104 }))).toBeNull();
  });
  it('un traguardo raggiunto resta raggiunto, con la data della prima volta', () => {
    const first = reachMilestones(milestones({ ...zero, lessons: 1 }), {}, 100);
    expect(first.fresh.map((m) => m.id)).toEqual(['lesson-1']);
    expect(first.reached).toEqual({ 'lesson-1': 100 });
    // I fatti tornano a zero (l'archivio ha scartato i tentativi vecchi): la data resta.
    const later = reachMilestones(milestones(zero), first.reached, 200);
    expect(later.fresh).toEqual([]);
    expect(later.reached).toEqual({ 'lesson-1': 100 });
    expect(reachMilestones(milestones({ ...zero, lessons: 1, days: 3 }), first.reached, 300).reached).toEqual({ 'lesson-1': 100, 'days-3': 300 });
  });
});

describe('fatti per i traguardi', () => {
  const attempt = (id: string, at: number, r: Partial<AttemptResult>, kind: AttemptRecord['targetKind'] = 'piece'): AttemptRecord => ({
    id: `${id}-${at}`, profileId: 'p', targetKind: kind, targetId: id, title: id, instrumentId: null, at, result: result(r),
  });
  const piece = (pieceId: string, p: Partial<PieceProgress>): PieceProgress => ({
    profileId: 'p', pieceId, attempts: 1, completedWait: false, completedTimed: false, bestCorrectRatio: null, lastBpm: null, lastHands: null,
    lastMode: null, lastView: null, transpositions: {}, handOverrides: null, lastPlayedAt: 0, ...p,
  });
  const base: StudyInput = { lessonsTotal: 14, lessonProgress: [], pieceProgress: [], attempts: [], twoHandsIds: new Set(['duo']), recordings: 0, training: undefined };
  const day = (d: number) => new Date(2026, 11, d, 18).getTime();

  it('senza dati è tutto a zero', () => {
    expect(studyFacts(base)).toEqual({ lessons: 0, lessonsTotal: 14, pieces: 0, piecesTimed: 0, twoHandsTimed: false, noAids: false, days: 0, recordings: 0, sightLevel: 0, techniqueBpm: 0 });
  });
  it('conta lezioni, brani, giorni diversi, registrazioni e livelli', () => {
    const f = studyFacts({
      ...base,
      lessonProgress: [
        { profileId: 'p', lessonId: 'a', status: 'completed', attempts: 1, lastView: null, lastBpm: null, completedAt: 1, updatedAt: 1 },
        { profileId: 'p', lessonId: 'b', status: 'started', attempts: 1, lastView: null, lastBpm: null, completedAt: null, updatedAt: 1 },
      ],
      pieceProgress: [piece('solo', { completedWait: true }), piece('duo', { completedTimed: true }), piece('altro', {})],
      attempts: [attempt('solo', day(1), {}), attempt('duo', day(1), {}), attempt('duo', day(3), {})],
      recordings: 2,
      training: { days: ['2026-12-03', '2026-12-20'], sight: { level: 3, streak: 0 }, technique: { a: 80, b: 96 } },
    });
    expect(f).toMatchObject({ lessons: 1, pieces: 2, piecesTimed: 1, days: 3, recordings: 2, sightLevel: 3, techniqueBpm: 96 });
  });
  it('due mani a tempo: solo con un brano a due parti, tutte e due le mani e fino in fondo', () => {
    const facts = (a: AttemptRecord) => studyFacts({ ...base, attempts: [a] }).twoHandsTimed;
    expect(facts(attempt('duo', 1, { mode: 'timed', hands: 'both' }))).toBe(true);
    expect(facts(attempt('duo', 1, { mode: 'timed', hands: 'R' }))).toBe(false);
    expect(facts(attempt('duo', 1, { mode: 'wait', hands: 'both' }))).toBe(false);
    expect(facts(attempt('solo', 1, { mode: 'timed', hands: 'both' }))).toBe(false);
    expect(facts(attempt('duo', 1, { mode: 'timed', hands: 'both', completed: false }))).toBe(false);
    expect(facts(attempt('duo', 1, { mode: 'timed', hands: 'both', demo: true }))).toBe(false);
  });
  it('solo spartito: un brano completo, letto bene, senza la guida dei tasti', () => {
    const facts = (a: AttemptRecord) => studyFacts({ ...base, attempts: [a] }).noAids;
    expect(facts(attempt('solo', 1, { view: 'score' }))).toBe(true);
    expect(facts(attempt('solo', 1, { view: 'both' }))).toBe(false);
    expect(facts(attempt('solo', 1, { view: 'score', correctNotes: 10 }))).toBe(false);
    expect(facts(attempt('solo', 1, { view: 'score' }, 'lesson'))).toBe(false);
  });
});

describe('testi per i bambini', () => {
  it('ogni lezione ha la spiegazione e le due consegne dette a un bambino', () => {
    for (const l of LESSONS) {
      expect(l.explanationChild?.length, l.id).toBeGreaterThan(0);
      expect(l.exercise.introChild, l.id).toBeTruthy();
      expect(l.check.introChild, l.id).toBeTruthy();
    }
  });
});

describe('voce di Nomo', () => {
  const voices = [{ name: 'Elsa' }, { name: 'Cosimo' }] as SpeechSynthesisVoice[];
  it('usa la voce scelta; se non c’è più, la prima italiana', () => {
    expect(pickVoice(voices, 'Cosimo')?.name).toBe('Cosimo');
    expect(pickVoice(voices, 'Sparita')?.name).toBe('Elsa');
    expect(pickVoice(voices, null)?.name).toBe('Elsa');
    expect(pickVoice([], 'Cosimo')).toBeUndefined();
  });
  it('le velocità vanno dalla lenta alla svelta, con la normale in mezzo', () => {
    expect(VOICE_RATES.map((r) => r.value)).toEqual([...VOICE_RATES.map((r) => r.value)].sort((a, b) => a - b));
    expect(VOICE_RATES.some((r) => r.value === 0.95)).toBe(true);
  });
});

