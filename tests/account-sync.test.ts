import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { canonical, mergeProfiles, mergeRow, type Row } from '../src/account/merge';
import { readSyncState, syncOnce, SYNC_META, type Remote } from '../src/account/sync';
import type { AttemptResult } from '../src/engine/types';
import { Repository, createProfile } from '../src/storage/repository';
import type { LearnerProfile, LessonProgress, PieceProgress } from '../src/storage/types';
import { addUser, openAccountDb, rpc } from './supabase';

let db: PGlite;
const opened: Repository[] = [];
beforeAll(async () => {
  db = await openAccountDb();
}, 60_000);
afterEach(() => {
  for (const r of opened.splice(0)) r.close();
});

let n = 0;
const device = async () => {
  const repo = await Repository.open(`sync-${++n}-${Math.random()}`);
  opened.push(repo);
  return repo;
};
const account = () => addUser(db, `u${++n}@esempio.it`);
const link = (user: string, count = { pull: 0, push: 0, rows: 0 }): Remote & { count: typeof count } => ({
  count,
  pull: async (after) => {
    count.pull++;
    const page = await rpc<Awaited<ReturnType<Remote['pull']>>>(db, user, 'pull_records', { p_after: after, p_limit: 40 });
    count.rows += page.records.length;
    return page;
  },
  push: (rows) => {
    count.push++;
    return rpc(db, user, 'push_records', { p_records: rows });
  },
});
const person = (name: string): LearnerProfile => createProfile({ name, ageBand: 'child', experience: 'none', goal: 'songs' });
const lesson = (profileId: string, lessonId: string, extra: Partial<LessonProgress> = {}): LessonProgress => ({
  profileId, lessonId, status: 'started', attempts: 1, lastView: null, lastBpm: null, completedAt: null, updatedAt: 1, ...extra,
});
const piece = (profileId: string, pieceId: string, extra: Partial<PieceProgress> = {}): PieceProgress => ({
  profileId, pieceId, attempts: 1, completedWait: false, completedTimed: false, bestCorrectRatio: null, lastBpm: null, lastHands: null,
  lastMode: null, lastView: null, transpositions: {}, handOverrides: null, lastPlayedAt: 1, ...extra,
});
/** Tutto il contenuto, in forma confrontabile. */
const picture = async (repo: Repository) => {
  const dump = await repo.dumpAll();
  return canonical(Object.fromEntries(Object.entries(dump).map(([k, rows]) => [k, (rows as unknown[]).map((r) => canonical(r)).sort()])));
};

describe('sincronizzazione', () => {
  it('ciò che è sul PC compare sul telefono, uguale', async () => {
    const user = await account();
    const [pc, phone] = [await device(), await device()];
    const p = await pc.saveProfile(person('Marta'));
    await pc.saveLessonProgress(lesson(p.id, 'u1-l1', { status: 'completed', completedAt: 5 }));
    await pc.savePieceProgress(piece(p.id, 'base/ode "strana" 1', { bestCorrectRatio: 0.1 + 0.2 }));
    await pc.addAttempt({ profileId: p.id, targetKind: 'piece', targetId: 'x', title: 'X', instrumentId: null, result: { a: 1 } as unknown as AttemptResult });
    await pc.saveRecording({ id: 'rec-1', profileId: p.id, pieceId: null, title: 'Mia', at: 1, durationSec: 2, notes: [[0, 0.5, 60, 80]] });
    expect((await syncOnce(pc, link(user), user)).changed).toBe(false);
    expect((await syncOnce(phone, link(user), user)).changed).toBe(true);
    expect(await picture(phone)).toBe(await picture(pc));
  });

  it('se non è cambiato nulla non scrive e non rilegge', async () => {
    const user = await account();
    const pc = await device();
    const p = await pc.saveProfile(person('Ugo'));
    for (let i = 0; i < 30; i++) await pc.saveLessonProgress(lesson(p.id, `l${i}`));
    await syncOnce(pc, link(user), user);
    const again = link(user);
    await syncOnce(pc, again, user);
    expect(again.count).toEqual({ pull: 1, push: 0, rows: 0 });
  });

  it('due dispositivi senza rete: stelle, giorni e lezioni di entrambi restano', async () => {
    const user = await account();
    const [a, b] = [await device(), await device()];
    const p = await a.saveProfile({ ...person('Lia'), course: { stars: { t1: 1 }, stickers: {} } });
    await syncOnce(a, link(user), user);
    await syncOnce(b, link(user), user);
    const onA = (await a.getProfile(p.id))!;
    const onB = (await b.getProfile(p.id))!;
    await a.saveProfile({ ...onA, course: { stars: { t1: 3, t2: 2 }, stickers: { gatto: 10 } }, training: { days: ['2026-12-20'], rhythm: 3 } });
    await a.saveLessonProgress(lesson(p.id, 'u1-l1', { status: 'completed', completedAt: 7, attempts: 2, updatedAt: 7 }));
    await new Promise((r) => setTimeout(r, 5));
    await b.saveProfile({ ...onB, name: 'Lia B.', course: { stars: { t1: 2, t3: 1 }, stickers: {} }, training: { days: ['2026-12-21'], rhythm: 1 } });
    await b.saveLessonProgress(lesson(p.id, 'u1-l1', { attempts: 5, updatedAt: 9 }));
    await syncOnce(a, link(user), user);
    await syncOnce(b, link(user), user);
    await syncOnce(a, link(user), user);
    expect(await picture(a)).toBe(await picture(b));
    const merged = (await a.getProfile(p.id))!;
    expect(merged).toMatchObject({ name: 'Lia B.', course: { stars: { t1: 3, t2: 2, t3: 1 }, stickers: { gatto: 10 } }, training: { days: ['2026-12-21', '2026-12-20'], rhythm: 3 } });
    expect((await a.listLessonProgress(p.id))[0]).toMatchObject({ status: 'completed', completedAt: 7, attempts: 5 });
  });

  it('un profilo eliminato sparisce ovunque con i suoi dati, anche se altrove era stato usato', async () => {
    const user = await account();
    const [a, b] = [await device(), await device()];
    const gone = await a.saveProfile(person('Via'));
    const stays = await a.saveProfile(person('Resta'));
    await a.saveLessonProgress(lesson(gone.id, 'l1'));
    await syncOnce(a, link(user), user);
    await syncOnce(b, link(user), user);
    await a.deleteProfile(gone.id);
    await b.saveProfile({ ...(await b.getProfile(gone.id))!, name: 'Cambiato' });
    await b.saveLessonProgress(lesson(gone.id, 'l2'));
    await syncOnce(b, link(user), user);
    await syncOnce(a, link(user), user);
    await syncOnce(b, link(user), user);
    await syncOnce(a, link(user), user);
    expect((await a.listProfiles()).map((p) => p.id)).toEqual([stays.id]);
    expect(await picture(a)).toBe(await picture(b));
    expect((await b.dumpAll()).lessonProgress).toEqual([]);
  });

  it('una copia ripristinata dopo l’eliminazione torna davvero', async () => {
    const user = await account();
    const [a, b] = [await device(), await device()];
    const p = await a.saveProfile(person('Copia'));
    await syncOnce(a, link(user), user);
    const dump = await a.dumpAll();
    await a.deleteProfile(p.id);
    await syncOnce(a, link(user), user);
    await a.writeAll(dump, false);
    await syncOnce(a, link(user), user);
    await syncOnce(b, link(user), user);
    expect((await b.listProfiles()).map((x) => x.name)).toEqual(['Copia']);
  });

  it('la rete cade a metà: al giro dopo riprende senza perdere né raddoppiare', async () => {
    const user = await account();
    const [a, b] = [await device(), await device()];
    const p = await a.saveProfile(person('Rete'));
    for (let i = 0; i < 250; i++) await a.saveLessonProgress(lesson(p.id, `l${i}`));
    const real = link(user);
    // La seconda scrittura arriva al server, ma la risposta si perde.
    let calls = 0;
    const flaky: Remote = {
      pull: real.pull,
      push: async (rows) => {
        const answer = await real.push(rows);
        if (++calls === 2) throw new Error('rete');
        return answer;
      },
    };
    await expect(syncOnce(a, flaky, user)).rejects.toThrow('rete');
    await syncOnce(a, real, user);
    await syncOnce(b, link(user), user);
    expect(await picture(b)).toBe(await picture(a));
    expect((await b.listLessonProgress(p.id)).length).toBe(250);
  });

  it('un altro account riparte da zero e non eredita le versioni del primo', async () => {
    const [u1, u2] = [await account(), await account()];
    const a = await device();
    await a.saveProfile(person('Uno'));
    await syncOnce(a, link(u1), u1);
    await syncOnce(a, link(u2), u2);
    expect((await readSyncState(a))?.userId).toBe(u2);
    const b = await device();
    await syncOnce(b, link(u2), u2);
    expect((await b.listProfiles()).map((p) => p.name)).toEqual(['Uno']);
  });

  it('righe rovinate dal server vengono ignorate', async () => {
    const a = await device();
    const bad: Remote = {
      pull: async (after) => ({
        more: false,
        records: after ? [] : [
          { store: 'profiles', key: 'p', data: { id: 'altro', name: 'x', ageBand: 'adult', prefs: {}, favorites: [] }, deleted: false, rev: 1 },
          { store: 'profiles', key: 'q', data: { id: 'q' }, deleted: false, rev: 2 },
          { store: 'meta' as never, key: 'ledSettings', data: { id: 'ledSettings' }, deleted: false, rev: 3 },
        ],
      }),
      push: async () => ({ before: 0, results: [] }),
    };
    await syncOnce(a, bad, 'x');
    expect(await a.listProfiles()).toEqual([]);
    expect(await a.getMeta(SYNC_META)).toMatchObject({ cursor: 3 });
  });

  it('modifiche a caso su tre dispositivi: alla fine sono tutti uguali', async () => {
    let seed = 7;
    const rnd = (k: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
    const user = await account();
    const all = [await device(), await device(), await device()];
    for (let step = 0; step < 160; step++) {
      const repo = all[rnd(3)];
      const list = await repo.listProfiles();
      const who = list[rnd(list.length || 1)];
      switch (rnd(8)) {
        case 0:
          if (list.length < 4) await repo.saveProfile(person(`P${step}`));
          break;
        case 1:
          if (who) await repo.saveProfile({ ...who, name: `N${step}`, course: { stars: { [`t${rnd(5)}`]: 1 + rnd(3) }, stickers: {} } });
          break;
        case 2:
          if (who) await repo.saveLessonProgress(lesson(who.id, `l${rnd(4)}`, { attempts: rnd(9), updatedAt: step }));
          break;
        case 3:
          if (who) await repo.savePieceProgress(piece(who.id, `b${rnd(4)}`, { attempts: rnd(9), lastPlayedAt: step }));
          break;
        case 4:
          if (who && rnd(4) === 0) await repo.deleteProfile(who.id);
          break;
        case 5:
          if (who) await repo.saveRecording({ id: `rec-${step}`, profileId: who.id, pieceId: null, title: '', at: step, durationSec: 1, notes: [] });
          break;
        default:
          await syncOnce(repo, link(user), user);
      }
    }
    for (let i = 0; i < 3; i++) for (const repo of all) await syncOnce(repo, link(user), user);
    const [x, y, z] = await Promise.all(all.map(picture));
    expect(y).toBe(x);
    expect(z).toBe(x);
  }, 60_000);
});

describe('unione di due versioni', () => {
  it('vale lo stesso in qualunque ordine si presentino', () => {
    const base = person('A');
    const a = { ...base, name: 'A', updatedAt: 10, favorites: ['x'], milestones: { m1: 5 }, training: { days: ['2026-01-02'], technique: { s: 80 } } };
    const b = { ...base, name: 'B', updatedAt: 20, favorites: [], milestones: { m1: 3, m2: 9 }, training: { days: ['2026-01-01'], technique: { s: 60, t: 50 } } };
    expect(canonical(mergeProfiles(a, b))).toBe(canonical(mergeProfiles(b, a)));
    expect(mergeProfiles(a, b)).toMatchObject({ name: 'B', favorites: [], milestones: { m1: 3, m2: 9 }, training: { days: ['2026-01-02', '2026-01-01'], technique: { s: 80, t: 50 } } });
    const l1 = lesson('p', 'l', { attempts: 3, updatedAt: 1, status: 'completed', completedAt: 1 }) as unknown as Row;
    const l2 = lesson('p', 'l', { attempts: 2, updatedAt: 2 }) as unknown as Row;
    expect(canonical(mergeRow('lessonProgress', l1, l2))).toBe(canonical(mergeRow('lessonProgress', l2, l1)));
  });
});
