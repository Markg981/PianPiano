import { describe, expect, it } from 'vitest';
import { LESSONS, UNITS } from '../src/content/lessons';
import { loadPacks } from '../src/content/packs';
import { currentLevel, levelKey, levelOfUnit, LEVELS, levelStatuses, nextItem, passLevels, scaleBest, scaleGoal, type LevelInput } from '../src/course/levels';
import type { LessonProgress, PieceProgress } from '../src/storage/types';
import { TECHNIQUE_KEYS } from '../src/training/technique';
import { MAX_EAR_LEVEL } from '../src/training/ear';
import { MAX_SIGHT_LEVEL } from '../src/training/sight';

const lesson = (lessonId: string): LessonProgress => ({ profileId: 'p', lessonId, status: 'completed', attempts: 1, lastView: null, lastBpm: null, completedAt: 1, updatedAt: 1 });
const piece = (pieceId: string, how: 'wait' | 'timed'): PieceProgress => ({
  profileId: 'p',
  pieceId,
  attempts: 1,
  completedWait: how === 'wait',
  completedTimed: how === 'timed',
  bestCorrectRatio: 1,
  lastBpm: null,
  lastHands: null,
  lastMode: null,
  lastView: null,
  transpositions: {},
  handOverrides: null,
  lastPlayedAt: 1,
});
const empty: LevelInput = { band: 'adult', lessonProgress: [], pieceProgress: [], training: undefined };
const lessonsOf = (units: number[]) => LESSONS.filter((l) => units.includes(l.unit)).map((l) => lesson(l.id));

describe('programma di studio per livelli', () => {
  it('ogni unità appartiene a un solo livello, nell’ordine del percorso', () => {
    expect(LEVELS.flatMap((l) => l.units)).toEqual(UNITS.map((u) => u.unit));
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    for (const u of UNITS) expect(levelOfUnit(u.unit)).not.toBeNull();
    expect(levelOfUnit(99)).toBeNull();
  });

  it('i brani del programma esistono, non si ripetono tra i livelli e lasciano una scelta vera', () => {
    const library = new Map(loadPacks().pieces.map((p) => [p.id, p]));
    const seen = new Set<string>();
    let before = 0;
    let hardest = 0;
    LEVELS.forEach((level, i) => {
      expect(level.need).toBeGreaterThanOrEqual(2);
      // Almeno due brani in più di quelli richiesti: scegliere è parte del metodo.
      expect(level.repertoire.length).toBeGreaterThanOrEqual(level.need + 2);
      for (const id of level.repertoire) {
        expect(library.has(id), id).toBe(true);
        expect(seen.has(id), id).toBe(false);
        seen.add(id);
      }
      // Nella prima metà cresce la media. Dal quinto livello ogni argomento nuovo comincia da uno
      // studio facile e arriva a un brano d'autore: lì a non tornare indietro è il brano più difficile.
      const mean = level.repertoire.reduce((sum, id) => sum + library.get(id)!.level, 0) / level.repertoire.length;
      const top = Math.max(...level.repertoire.map((id) => library.get(id)!.level));
      if (i < 5) {
        expect(mean).toBeGreaterThan(before);
        before = mean;
      } else {
        expect(mean).toBeGreaterThan(4);
      }
      expect(top).toBeGreaterThanOrEqual(hardest);
      hardest = top;
    });
    // Il primo livello non chiede brani difficili.
    expect(Math.max(...LEVELS[0].repertoire.map((id) => library.get(id)!.level))).toBeLessThanOrEqual(2);
  });

  it('tecnica, lettura e orecchio chiedono cose che l’app sa proporre, e mai meno del livello prima', () => {
    let sight = 0;
    let ear = 0;
    for (const level of LEVELS) {
      if (level.scale) expect(TECHNIQUE_KEYS.some((k) => k.id === level.scale!.key)).toBe(true);
      expect(level.sight).toBeLessThanOrEqual(MAX_SIGHT_LEVEL);
      expect(level.ear).toBeLessThanOrEqual(MAX_EAR_LEVEL);
      expect(level.sight).toBeGreaterThanOrEqual(sight);
      expect(level.ear).toBeGreaterThanOrEqual(ear);
      sight = level.sight;
      ear = level.ear;
    }
    // Nel primo livello il battito non è ancora stato studiato: non si chiede «A tempo».
    expect(LEVELS[0].timed).toBe(false);
    expect(LEVELS.slice(1).every((l) => l.timed)).toBe(true);
  });

  it('all’inizio nulla è fatto e il livello in corso è il primo', () => {
    const statuses = levelStatuses(empty);
    expect(statuses.every((s) => !s.done)).toBe(true);
    expect(statuses[0].ratio).toBe(0);
    expect(statuses[0].lessonsLeft).toHaveLength(8);
    expect(currentLevel(statuses, {}).level.id).toBe('l1');
    expect(nextItem(statuses[0])?.kind).toBe('lessons');
  });

  it('il primo livello si supera con le lezioni, due brani a scelta e un po’ di lettura', () => {
    const input: LevelInput = {
      band: 'adult',
      lessonProgress: lessonsOf([1, 2, 3, 4]),
      pieceProgress: [piece('base/tre-note', 'wait'), piece('base/mary-lamb', 'wait')],
      training: { sight: { level: 1, streak: 0 } },
    };
    let s = levelStatuses(input)[0];
    expect(s.items.map((i) => [i.kind, i.done])).toEqual([['lessons', true], ['repertoire', true], ['sight', false]]);
    expect(s.done).toBe(false);
    expect(nextItem(s)?.kind).toBe('sight');
    s = levelStatuses({ ...input, training: { sight: { level: 2, streak: 0 } } })[0];
    expect(s.done).toBe(true);
    expect(s.ratio).toBe(1);
    // Un brano di un altro livello non conta per questo.
    const other = levelStatuses({ ...input, pieceProgress: [piece('base/tre-note', 'wait'), piece('base/greensleeves', 'timed')] })[0];
    expect(other.items[1]).toMatchObject({ value: 1, goal: 2, done: false });
  });

  it('dal secondo livello i brani valgono solo se suonati «A tempo»', () => {
    const base: LevelInput = { band: 'adult', lessonProgress: lessonsOf([5, 6, 7, 8]), pieceProgress: [], training: { sight: { level: 3, streak: 0 }, ear: { note: 2 } } };
    const waited = levelStatuses({ ...base, pieceProgress: ['base/fra-martino', 'base/il-punto', 'base/crome-in-fila'].map((id) => piece(id, 'wait')) })[1];
    expect(waited.items.find((i) => i.kind === 'repertoire')).toMatchObject({ value: 0, done: false });
    const timed = levelStatuses({ ...base, pieceProgress: ['base/fra-martino', 'base/il-punto', 'base/crome-in-fila'].map((id) => piece(id, 'timed')) })[1];
    expect(timed.done).toBe(true);
    expect(timed.piecesDone).toEqual(['base/fra-martino', 'base/crome-in-fila', 'base/il-punto']);
  });

  it('la scala vale con una mano o con due, e il tempo richiesto è più comodo per i bambini', () => {
    const l3 = LEVELS[2];
    expect(scaleGoal(l3, 'adult')).toBe(72);
    expect(scaleGoal(l3, 'child')).toBeLessThan(72);
    expect(scaleGoal(l3, 'child') % 4).toBe(0);
    expect(scaleGoal(LEVELS[0], 'adult')).toBe(0);
    expect(scaleBest(l3, { technique: { 'scale:C:L': 66, 'scale:C:both': 60, 'scale:G:R': 120, 'arpeggio:C:R': 100 } })).toBe(66);
    const status = levelStatuses({ ...empty, training: { technique: { 'scale:C:R': 72 } } })[2];
    expect(status.items.find((i) => i.kind === 'scale')).toMatchObject({ done: true, value: 72, goal: 72 });
  });

  it('un livello superato resta superato anche se poi la lettura scende', () => {
    const input: LevelInput = {
      band: 'adult',
      lessonProgress: lessonsOf([1, 2, 3, 4]),
      pieceProgress: [piece('base/tre-note', 'wait'), piece('base/cinque-dita', 'timed')],
      training: { sight: { level: 2, streak: 0 } },
    };
    const first = passLevels(levelStatuses(input), { 'lesson-1': 5 }, 1000);
    expect(first.fresh.map((s) => s.level.id)).toEqual(['l1']);
    expect(first.reached).toEqual({ 'lesson-1': 5, [levelKey(LEVELS[0])]: 1000 });
    // La lettura torna al livello 1: il programma non risulta più completo, ma la data resta.
    const later = levelStatuses({ ...input, training: { sight: { level: 1, streak: 0 } } });
    expect(later[0].done).toBe(false);
    const again = passLevels(later, first.reached, 2000);
    expect(again.fresh).toEqual([]);
    expect(again.reached).toBe(first.reached);
    expect(currentLevel(later, first.reached).level.id).toBe('l2');
  });

  it('quando sono tutti superati il livello in corso resta l’ultimo', () => {
    const statuses = levelStatuses(empty);
    const reached = Object.fromEntries(LEVELS.map((l) => [levelKey(l), 1]));
    expect(currentLevel(statuses, reached).level.id).toBe(LEVELS[LEVELS.length - 1].id);
  });
});
