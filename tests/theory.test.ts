import { describe, expect, it } from 'vitest';
import { mergeProfiles } from '../src/account/merge';
import { loadPacks } from '../src/content/packs';
import { buildSteps } from '../src/music/timeline';
import { mod } from '../src/music/pitch';
import type { LearnerProfile, PieceProgress } from '../src/storage/types';
import { buildDaily } from '../src/training/daily';
import { LightDrill } from '../src/training/lights';
import { blockRounds, coldKey, coldStart, handGroups, slowBpm } from '../src/training/study';
import { CIRCLE, HARMONIC_MINOR, nextTheory, scaleNames, scaleOf, signatureText, THEORY, theoryPassed, tonicMidi } from '../src/training/theory';

const pcs = (midis: number[]) => midis.map((m) => mod(m, 12));

describe('teoria: scale e tonalità', () => {
  it('ogni scala ha sette nomi diversi, e i nomi corrispondono ai tasti', () => {
    const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    for (const fifths of CIRCLE) for (const mode of ['major', 'minor'] as const) {
      const names = scaleNames({ fifths, mode }, 'en');
      expect(new Set(names.map((n) => n[0])).size).toBe(7);
      const fromNames = names.map((n) => mod(PC[n[0]] + (n.includes('♯') ? 1 : n.includes('♭') ? -1 : 0), 12));
      expect(fromNames).toEqual(pcs(scaleOf({ fifths, mode })).slice(0, 7));
      expect(names.filter((n) => n.length > 1)).toHaveLength(Math.abs(fifths));
    }
  });
  it('il circolo sale di quinta e la relativa minore ha le stesse note', () => {
    CIRCLE.forEach((fifths, i) => {
      const next = CIRCLE[(i + 1) % 12];
      expect(mod(tonicMidi({ fifths: next, mode: 'major' }) - tonicMidi({ fifths, mode: 'major' }), 12)).toBe(7);
      const sort = (x: number[]) => [...new Set(pcs(x))].sort((a, b) => a - b);
      expect(sort(scaleOf({ fifths, mode: 'minor' }))).toEqual(sort(scaleOf({ fifths, mode: 'major' })));
    });
  });
  it('casi noti', () => {
    expect(scaleNames({ fifths: 1, mode: 'major' }, 'it').join(' ')).toBe('Sol La Si Do Re Mi Fa♯');
    expect(scaleNames({ fifths: -3, mode: 'minor' }, 'it').join(' ')).toBe('Do Re Mi♭ Fa Sol La♭ Si♭');
    expect(scaleOf({ fifths: 0, mode: 'minor' }, HARMONIC_MINOR)).toEqual([57, 59, 60, 62, 64, 65, 68, 69]);
    expect([0, 1, -1, 4].map(signatureText)).toEqual(['nessuna alterazione', '1 diesis', '1 bemolle', '4 diesis']);
  });
});

describe('teoria: capitoli e prove', () => {
  it('ogni domanda è ben fatta, qualunque sia il sorteggio', () => {
    for (const c of THEORY) for (let seed = 1; seed <= 80; seed++) for (const naming of ['it', 'en'] as const) {
      const list = c.questions(seed, naming);
      expect(list.length).toBeGreaterThanOrEqual(4);
      for (const q of list) {
        expect(q.prompt && q.why).toBeTruthy();
        if (q.kind === 'choice') {
          expect(new Set(q.options).size, `${c.id}: ${q.prompt}`).toBe(q.options.length);
          expect(q.options.length).toBeGreaterThanOrEqual(3);
          expect(q.correct).toBeGreaterThanOrEqual(0);
        } else for (const m of q.midis) expect(m >= 48 && m <= 84, `${c.id}: ${m}`).toBe(true);
      }
    }
  });
  it('le risposte a scelta sono quelle giuste', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const q of THEORY.find((c) => c.id === 'quinte')!.questions(seed, 'it')) {
        if (q.kind !== 'choice') continue;
        const right = q.options[q.correct];
        const sign = (k: string) => ({ Sol: '1 diesis', Re: '2 diesis', La: '3 diesis', Mi: '4 diesis', Fa: '1 bemolle', 'Si♭': '2 bemolli', 'Mi♭': '3 bemolli', 'La♭': '4 bemolli' })[k];
        const key = /in chiave (.+) maggiore\?/.exec(q.prompt);
        if (key) expect(right).toBe(sign(key[1]));
        else expect(q.prompt).toContain(sign(right.replace(' maggiore', ''))!);
      }
    }
  });
  it('senza aiuto finché non si sbaglia due volte', () => {
    const d = new LightDrill([{ keys: [{ midi: 67, hand: 'R' }] }], 'ask', 0, { anyOctave: true });
    d.tick(60_000);
    expect(d.view(60_000).lit).toEqual([]);
    d.noteOn(60, 60_100);
    expect(d.view(60_100).lit).toEqual([]);
    d.noteOn(62, 60_200);
    expect(d.view(60_200).lit.map((k) => k.midi)).toEqual([67]);
    d.noteOn(55, 60_300);
    expect(d.view(60_300)).toMatchObject({ phase: 'ok', outcome: { alone: 0 } });
  });
  it('propone il capitolo più facile ancora da fare, e unisce i dispositivi', () => {
    expect(nextTheory(undefined)?.id).toBe('toni');
    expect(nextTheory({ toni: 3, alterazioni: 1 })?.id).toBe('alterazioni');
    expect(nextTheory(Object.fromEntries(THEORY.map((c) => [c.id, 2])))).toBeNull();
    expect(theoryPassed({ toni: 3, alterazioni: 1, altro: 3 })).toBe(1);
    const p = (updatedAt: number, theory: Record<string, number>) => ({ id: 'p', updatedAt, createdAt: 1, training: { theory } }) as unknown as LearnerProfile;
    expect(mergeProfiles(p(1, { a: 3 }), p(2, { a: 1, b: 2 })).training?.theory).toEqual({ a: 3, b: 2 });
  });
});

describe('metodi di studio', () => {
  const library = loadPacks().pieces;
  const done = (pieceId: string, lastPlayedAt = 1) => ({ pieceId, profileId: 'p', completedWait: true, completedTimed: true, lastPlayedAt, attempts: 1 }) as unknown as PieceProgress;

  it('«accordo e poi note»: gruppi di tasti diversi, sotto una mano, collegati tra loro', () => {
    let pieces = 0;
    for (const piece of library) for (const hand of ['R', 'L'] as const) {
      const groups = handGroups(buildSteps(piece.score, piece.twoHands ? hand : 'both'), hand);
      if (groups.length) pieces++;
      for (const g of groups) {
        expect(g.length).toBeGreaterThanOrEqual(3);
        expect(g.length).toBeLessThanOrEqual(5);
        expect(new Set(g).size).toBe(g.length);
        expect(Math.max(...g) - Math.min(...g)).toBeLessThanOrEqual(12);
      }
    }
    expect(pieces).toBeGreaterThan(20);
    const ode = library.find((p) => p.id === 'base/inno-alla-gioia')!;
    const groups = handGroups(buildSteps(ode.score, 'R'), 'R');
    expect(groups[0]).toEqual([64, 65, 67]);
    const rounds = blockRounds(groups, 'R');
    expect(rounds).toHaveLength(groups.length * 2);
    expect(rounds[0].together).toBe(true);
    expect(rounds[1].together).toBeUndefined();
  });
  it('«a freddo»: solo brani finiti, mai la prima frase, mai due volte di fila la stessa', () => {
    expect(coldStart([], library, 1)).toBeNull();
    const progress = [done('base/inno-alla-gioia')];
    for (let seed = 1; seed < 40; seed++) expect(coldStart(progress, library, seed)!.range.start).toBeGreaterThan(0);
    const many = library.slice(0, 12).map((p) => done(p.id));
    for (let seed = 1; seed < 40; seed++) {
      const a = coldStart(many, library, seed)!;
      expect(coldKey(coldStart(many, library, seed, coldKey(a))!)).not.toBe(coldKey(a));
    }
  });
  it('«chiusura lenta»: ultima voce del giorno, a metà velocità, solo con un brano già suonato', () => {
    const base = { now: 0, library, favorites: [], lesson: null, minutes: 30 };
    expect(buildDaily({ ...base, progress: [] }).some((i) => i.kind === 'slow')).toBe(false);
    const items = buildDaily({ ...base, progress: [done('base/inno-alla-gioia')] });
    expect(items[items.length - 1]).toMatchObject({ kind: 'slow', target: { pieceId: 'base/inno-alla-gioia', slow: true } });
    expect(slowBpm({ tempoBpm: 92 })).toBeLessThan(50);
  });
});
