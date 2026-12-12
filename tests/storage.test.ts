import { afterEach, describe, expect, it } from 'vitest';
import { PracticeSession } from '../src/engine/session';
import { ManualClock, type AttemptResult } from '../src/engine/types';
import { findPreset } from '../src/instruments/presets';
import { instrumentFromPreset, instrumentRange } from '../src/instruments/profile';
import type { HandSelection, Score } from '../src/music/model';
import { checkRange } from '../src/music/range';
import { buildSteps } from '../src/music/timeline';
import { transposeScore } from '../src/music/transpose';
import { backupFileName, exportBackup, parseBackupText, restoreBackup, validateBackup } from '../src/storage/backup';
import { MAX_ATTEMPTS_PER_PROFILE, Repository, createProfile } from '../src/storage/repository';
import type { ImportedPiece, LessonProgress, PieceProgress } from '../src/storage/types';
import { testPiece } from './fixtures';

let counter = 0;
const opened: Repository[] = [];

/** Ogni test usa un database con un nome proprio: nessuno stato condiviso. */
function freshName(): string {
  counter += 1;
  return `pp-test-${counter}-${Math.random().toString(36).slice(2)}`;
}

async function open(name = freshName()): Promise<Repository> {
  const repo = await Repository.open(name);
  opened.push(repo);
  return repo;
}

afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

/** Suona davvero il brano con il motore di pratica (percorso demo) e restituisce il risultato. */
function play(score: Score, hands: HandSelection = 'both', mistakes: number[] = []): AttemptResult {
  const clock = new ManualClock();
  const session = new PracticeSession(score, { clock, mode: 'wait', hands });
  for (const wrong of mistakes) {
    clock.advance(400);
    session.handleNoteOn(wrong, clock.now(), 'demo');
  }
  for (const step of buildSteps(score, hands)) {
    clock.advance(500);
    for (const midi of step.midis) session.handleNoteOn(midi, clock.now(), 'demo');
  }
  const result = session.result();
  if (!result) throw new Error('nessun risultato');
  return result;
}

function lesson(profileId: string, lessonId: string, completed = true): LessonProgress {
  return {
    profileId,
    lessonId,
    status: completed ? 'completed' : 'started',
    attempts: 1,
    lastView: 'both',
    lastBpm: 60,
    completedAt: completed ? 1000 : null,
    updatedAt: 1000,
  };
}

function piece(profileId: string, pieceId: string, extra: Partial<PieceProgress> = {}): PieceProgress {
  return {
    profileId,
    pieceId,
    attempts: 1,
    completedWait: true,
    completedTimed: false,
    bestCorrectRatio: 1,
    lastBpm: 60,
    lastHands: 'both',
    lastMode: 'wait',
    lastView: 'both',
    transpositions: {},
    handOverrides: null,
    lastPlayedAt: 2000,
    ...extra,
  };
}

function imported(profileId: string, id: string): ImportedPiece {
  return { id, profileId, title: 'Il mio brano', format: 'musicxml', fileName: 'mio.musicxml', addedAt: 3000, score: testPiece() };
}

describe('salvataggio e ripristino del progresso', () => {
  it('profilo, strumento, lezione, brano e risultato sopravvivono alla chiusura', async () => {
    const name = freshName();
    const first = await open(name);
    const profile = await first.saveProfile(createProfile({ name: '  Marco ', ageBand: 'adult', experience: 'none', goal: 'songs' }, 10));
    expect(profile.name).toBe('Marco');
    expect(profile.minutesPerSession).toBe(20);
    const instrument = await first.saveInstrument(instrumentFromPreset(findPreset('yamaha-psr-e383')!, profile.id, 20));
    await first.setActiveInstrument(profile.id, instrument.id);
    await first.saveLessonProgress(lesson(profile.id, 'u1-l1'));
    await first.savePieceProgress(piece(profile.id, 'studio-tre-note'));
    const result = play(testPiece(), 'both', [61]);
    const saved = await first.addAttempt({
      profileId: profile.id,
      targetKind: 'piece',
      targetId: 'studio-tre-note',
      title: 'Studio di prova',
      instrumentId: instrument.id,
      result,
      at: 5000,
    });
    await first.setMeta('lastProfileId', profile.id);
    first.close();
    opened.length = 0;

    const second = await open(name);
    const profiles = await second.listProfiles();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({ id: profile.id, name: 'Marco', ageBand: 'adult', activeInstrumentId: instrument.id });
    expect(await second.listInstruments(profile.id)).toEqual([instrument]);
    expect(await second.listLessonProgress(profile.id)).toEqual([lesson(profile.id, 'u1-l1')]);
    expect(await second.getPieceProgress(profile.id, 'studio-tre-note')).toEqual(piece(profile.id, 'studio-tre-note'));
    const attempts = await second.listAttempts(profile.id);
    expect(attempts).toEqual([saved]);
    // Il risultato salvato è quello prodotto dal motore: una nota sbagliata, brano completato.
    expect(attempts[0].result).toMatchObject({ mode: 'wait', completed: true, wrongNotes: 1, demo: true });
    expect(attempts[0].result.correctNotes).toBe(attempts[0].result.expectedNotes);
    expect(await second.getMeta<string>('lastProfileId')).toBe(profile.id);
  });

  it('i tentativi escono dal più recente e si possono filtrare', async () => {
    const repo = await open();
    const profile = await repo.saveProfile(createProfile({ name: 'Ada', ageBand: 'teen', experience: 'some', goal: 'reading' }));
    const result = play(testPiece(), 'R');
    for (const [i, target] of ['a', 'b', 'a', 'c'].entries()) {
      await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: target, title: target, instrumentId: null, result, at: 100 * (i + 1) });
    }
    expect((await repo.listAttempts(profile.id)).map((a) => a.at)).toEqual([400, 300, 200, 100]);
    expect((await repo.listAttempts(profile.id, { limit: 2 })).map((a) => a.targetId)).toEqual(['c', 'a']);
    expect((await repo.listAttempts(profile.id, { targetId: 'a' })).map((a) => a.at)).toEqual([300, 100]);
  });

  it('conserva solo i tentativi più recenti di ogni profilo', async () => {
    const repo = await open();
    const profile = await repo.saveProfile(createProfile({ name: 'Leo', ageBand: 'child', experience: 'none', goal: 'explore' }));
    const other = await repo.saveProfile(createProfile({ name: 'Mia', ageBand: 'child', experience: 'none', goal: 'explore' }));
    const result = play(testPiece(), 'R');
    await repo.addAttempt({ profileId: other.id, targetKind: 'piece', targetId: 'x', title: 'x', instrumentId: null, result, at: 1 });
    await repo.writeAll(
      {
        profiles: [],
        instruments: [],
        lessonProgress: [],
        pieceProgress: [],
        importedPieces: [],
        attempts: Array.from({ length: MAX_ATTEMPTS_PER_PROFILE }, (_, i) => ({
          id: `old-${i}`,
          profileId: profile.id,
          targetKind: 'piece' as const,
          targetId: 'p',
          title: 'p',
          instrumentId: null,
          at: 10 + i,
          result,
        })),
      },
      false,
    );
    await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: 'p', title: 'p', instrumentId: null, result, at: 99999 });
    const kept = await repo.listAttempts(profile.id);
    expect(kept).toHaveLength(MAX_ATTEMPTS_PER_PROFILE);
    expect(kept[0].at).toBe(99999);
    expect(kept.some((a) => a.id === 'old-0')).toBe(false); // il più vecchio è stato eliminato
    expect(await repo.listAttempts(other.id)).toHaveLength(1); // l'altro profilo non è toccato
  });
});

describe('isolamento tra profili', () => {
  async function twoProfiles() {
    const repo = await open();
    const adult = await repo.saveProfile(createProfile({ name: 'Marco', ageBand: 'adult', experience: 'none', goal: 'songs' }, 1));
    const child = await repo.saveProfile(createProfile({ name: 'Giulia', ageBand: 'child', experience: 'none', goal: 'explore' }, 2));
    const result = play(testPiece(), 'R');
    for (const p of [adult, child]) {
      const ins = await repo.saveInstrument(instrumentFromPreset(findPreset('generic-61')!, p.id));
      await repo.setActiveInstrument(p.id, ins.id);
      await repo.saveLessonProgress(lesson(p.id, 'u1-l1', p === adult));
      await repo.savePieceProgress(piece(p.id, 'fra-martino', { attempts: p === adult ? 7 : 1 }));
      await repo.saveImported(imported(p.id, `imp-${p.id}`));
      await repo.addAttempt({ profileId: p.id, targetKind: 'piece', targetId: 'fra-martino', title: 'Fra Martino', instrumentId: ins.id, result });
    }
    return { repo, adult, child };
  }

  it('ogni profilo vede solo i propri dati, anche per lo stesso brano', async () => {
    const { repo, adult, child } = await twoProfiles();
    expect((await repo.listProfiles()).map((p) => p.name)).toEqual(['Marco', 'Giulia']);
    expect(createProfile({ name: 'x', ageBand: 'child', experience: 'none', goal: 'explore' }).minutesPerSession).toBe(10);
    for (const p of [adult, child]) {
      expect((await repo.listInstruments(p.id)).every((i) => i.profileId === p.id)).toBe(true);
      expect(await repo.listInstruments(p.id)).toHaveLength(1);
      expect(await repo.listLessonProgress(p.id)).toHaveLength(1);
      expect(await repo.listPieceProgress(p.id)).toHaveLength(1);
      expect((await repo.listImported(p.id)).map((i) => i.id)).toEqual([`imp-${p.id}`]);
      expect((await repo.listAttempts(p.id)).every((a) => a.profileId === p.id)).toBe(true);
    }
    expect((await repo.getPieceProgress(adult.id, 'fra-martino'))?.attempts).toBe(7);
    expect((await repo.getPieceProgress(child.id, 'fra-martino'))?.attempts).toBe(1);
    expect((await repo.listLessonProgress(adult.id))[0].status).toBe('completed');
    expect((await repo.listLessonProgress(child.id))[0].status).toBe('started');
  });

  it('eliminare un profilo porta via solo i suoi dati', async () => {
    const { repo, adult, child } = await twoProfiles();
    await repo.setMeta('lastProfileId', child.id);
    await repo.deleteProfile(child.id);
    expect((await repo.listProfiles()).map((p) => p.id)).toEqual([adult.id]);
    expect(await repo.listInstruments(child.id)).toEqual([]);
    expect(await repo.listLessonProgress(child.id)).toEqual([]);
    expect(await repo.listPieceProgress(child.id)).toEqual([]);
    expect(await repo.listAttempts(child.id)).toEqual([]);
    expect(await repo.listImported(child.id)).toEqual([]);
    expect(await repo.getMeta('lastProfileId')).toBeUndefined();
    // L'altro profilo è intatto.
    expect(await repo.listInstruments(adult.id)).toHaveLength(1);
    expect(await repo.listLessonProgress(adult.id)).toHaveLength(1);
    expect((await repo.getPieceProgress(adult.id, 'fra-martino'))?.attempts).toBe(7);
    expect(await repo.listAttempts(adult.id)).toHaveLength(1);
    expect(await repo.listImported(adult.id)).toHaveLength(1);
    const dump = await repo.dumpAll();
    expect(Object.values(dump).flat().some((r) => 'profileId' in r && r.profileId === child.id)).toBe(false);
  });

  it('non si può attivare né eliminare lo strumento di un altro profilo', async () => {
    const { repo, adult, child } = await twoProfiles();
    const [childInstrument] = await repo.listInstruments(child.id);
    const before = await repo.getProfile(adult.id);
    const after = await repo.setActiveInstrument(adult.id, childInstrument.id);
    expect(after?.activeInstrumentId).toBe(before?.activeInstrumentId);
    await repo.deleteInstrument(adult.id, childInstrument.id);
    expect(await repo.listInstruments(child.id)).toHaveLength(1);
    await repo.deleteImported(adult.id, `imp-${child.id}`);
    expect(await repo.listImported(child.id)).toHaveLength(1);
  });

  it('eliminare un brano importato elimina anche il suo progresso, non quello degli altri brani', async () => {
    const { repo, adult } = await twoProfiles();
    const id = `imp-${adult.id}`;
    await repo.savePieceProgress(piece(adult.id, id));
    await repo.deleteImported(adult.id, id);
    expect(await repo.listImported(adult.id)).toEqual([]);
    expect(await repo.getPieceProgress(adult.id, id)).toBeUndefined();
    expect(await repo.getPieceProgress(adult.id, 'fra-martino')).toBeDefined();
  });
});

describe('cambio di strumento durante lo stesso percorso', () => {
  it('passare da 61 a 88 tasti (e a 25) conserva percorso, preferiti e progressi', async () => {
    const repo = await open();
    let profile = await repo.saveProfile({
      ...createProfile({ name: 'Marco', ageBand: 'adult', experience: 'some', goal: 'songs' }),
      startUnit: 2,
      favorites: ['fra-martino', 'inno-alla-gioia'],
    });
    const home = await repo.saveInstrument(instrumentFromPreset(findPreset('yamaha-psr-e383')!, profile.id, 1));
    const school = await repo.saveInstrument(instrumentFromPreset(findPreset('generic-88')!, profile.id, 2));
    const mini = await repo.saveInstrument(instrumentFromPreset(findPreset('generic-25')!, profile.id, 3));
    profile = (await repo.setActiveInstrument(profile.id, home.id))!;

    // A casa, sulla 61 tasti: lezione completata e brano suonato senza trasposizione.
    const score = testPiece();
    expect(checkRange(score, instrumentRange(home)).fits).toBe(true);
    await repo.saveLessonProgress(lesson(profile.id, 'u1-l1'));
    await repo.savePieceProgress(piece(profile.id, 'prova'));
    await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: 'prova', title: 'Prova', instrumentId: home.id, result: play(score), at: 100 });

    // A lezione, sul pianoforte da 88 tasti.
    profile = (await repo.setActiveInstrument(profile.id, school.id))!;
    expect(profile.activeInstrumentId).toBe(school.id);
    expect(profile).toMatchObject({ startUnit: 2, favorites: ['fra-martino', 'inno-alla-gioia'] });
    expect(checkRange(score, instrumentRange(school)).fits).toBe(true);
    await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: 'prova', title: 'Prova', instrumentId: school.id, result: play(score), at: 200 });

    // In viaggio, sulla 25 tasti: il brano non rientra, la trasposizione è proposta e accettata solo per questo strumento.
    profile = (await repo.setActiveInstrument(profile.id, mini.id))!;
    const check = checkRange(score, instrumentRange(mini));
    expect(check.fits).toBe(false);
    const progress = (await repo.getPieceProgress(profile.id, 'prova'))!;
    expect(progress.transpositions[mini.id]).toBeUndefined(); // niente è applicato da solo
    await repo.savePieceProgress({ ...progress, attempts: 3, transpositions: { ...progress.transpositions, [mini.id]: check.suggestion! } });
    const transposed = transposeScore(score, check.suggestion!);
    await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: 'prova', title: 'Prova', instrumentId: mini.id, result: play(transposed), at: 300 });

    // Di nuovo a casa: tutto è ancora lì e la trasposizione vale solo per la 25 tasti.
    profile = (await repo.setActiveInstrument(profile.id, home.id))!;
    expect(profile).toMatchObject({ activeInstrumentId: home.id, startUnit: 2, favorites: ['fra-martino', 'inno-alla-gioia'] });
    expect(await repo.listLessonProgress(profile.id)).toEqual([lesson(profile.id, 'u1-l1')]);
    const final = (await repo.getPieceProgress(profile.id, 'prova'))!;
    expect(final.attempts).toBe(3);
    expect(final.transpositions).toEqual({ [mini.id]: 5 });
    expect(final.transpositions[home.id] ?? 0).toBe(0);
    const attempts = await repo.listAttempts(profile.id, { targetId: 'prova' });
    expect(attempts.map((a) => a.instrumentId)).toEqual([mini.id, school.id, home.id]);
    expect(attempts.map((a) => a.result.transposedBy)).toEqual([5, 0, 0]);
    expect(await repo.listInstruments(profile.id)).toHaveLength(3);
  });

  it('eliminare lo strumento attivo passa a un altro senza toccare i progressi', async () => {
    const repo = await open();
    let profile = await repo.saveProfile(createProfile({ name: 'Marco', ageBand: 'adult', experience: 'some', goal: 'songs' }));
    const a = await repo.saveInstrument(instrumentFromPreset(findPreset('generic-61')!, profile.id, 1));
    const b = await repo.saveInstrument(instrumentFromPreset(findPreset('generic-88')!, profile.id, 2));
    profile = (await repo.setActiveInstrument(profile.id, b.id))!;
    await repo.saveLessonProgress(lesson(profile.id, 'u1-l1'));
    await repo.deleteInstrument(profile.id, b.id);
    expect((await repo.getProfile(profile.id))?.activeInstrumentId).toBe(a.id);
    await repo.deleteInstrument(profile.id, a.id);
    expect((await repo.getProfile(profile.id))?.activeInstrumentId).toBeNull();
    expect(await repo.listLessonProgress(profile.id)).toHaveLength(1);
  });
});

describe('esportazione e ripristino dei dati locali', () => {
  async function populated() {
    const repo = await open();
    const profile = await repo.saveProfile(createProfile({ name: 'Marco', ageBand: 'adult', experience: 'none', goal: 'songs' }, 1));
    const instrument = await repo.saveInstrument(instrumentFromPreset(findPreset('yamaha-psr-e383')!, profile.id, 2));
    await repo.setActiveInstrument(profile.id, instrument.id);
    await repo.saveLessonProgress(lesson(profile.id, 'u1-l1'));
    await repo.savePieceProgress(piece(profile.id, 'prova', { transpositions: { [instrument.id]: -12 } }));
    await repo.saveImported(imported(profile.id, 'imp-1'));
    await repo.addAttempt({ profileId: profile.id, targetKind: 'piece', targetId: 'prova', title: 'Prova', instrumentId: instrument.id, result: play(testPiece()), at: 50 });
    return { repo, profile, instrument };
  }

  it('un\'esportazione passa per JSON e si ripristina identica in un archivio vuoto', async () => {
    const { repo } = await populated();
    const backup = await exportBackup(repo, new Date('2026-12-12T10:00:00Z'));
    expect(backup).toMatchObject({ format: 'piano-percorso-export', schemaVersion: 1, exportedAt: '2026-12-12T10:00:00.000Z' });
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const target = await open();
    await restoreBackup(target, parsed.data, 'replace');
    expect(await target.dumpAll()).toEqual(await repo.dumpAll());
    // Lo spartito importato è ancora utilizzabile dal motore dopo il giro in JSON.
    const [restored] = await target.listImported(parsed.data.profiles[0].id);
    expect(buildSteps(restored.score).map((s) => s.midis)).toEqual(buildSteps(testPiece()).map((s) => s.midis));
    expect(backupFileName(new Date('2026-12-12T10:00:00Z'))).toBe('piano-percorso-2026-12-12.json');
  });

  it('"sostituisci" elimina i dati presenti, "unisci" li conserva', async () => {
    const { repo, profile } = await populated();
    const backup = await exportBackup(repo);

    const replaced = await open();
    const stranger = await replaced.saveProfile(createProfile({ name: 'Ospite', ageBand: 'teen', experience: 'none', goal: 'explore' }));
    await replaced.saveLessonProgress(lesson(stranger.id, 'u1-l1'));
    await replaced.setMeta('lastProfileId', stranger.id);
    await restoreBackup(replaced, backup, 'replace');
    expect((await replaced.listProfiles()).map((p) => p.id)).toEqual([profile.id]);
    expect(await replaced.listLessonProgress(stranger.id)).toEqual([]);
    expect(await replaced.getMeta('lastProfileId')).toBeUndefined();

    const merged = await open();
    const guest = await merged.saveProfile(createProfile({ name: 'Ospite', ageBand: 'teen', experience: 'none', goal: 'explore' }, 0));
    await merged.saveLessonProgress(lesson(guest.id, 'u2-l1'));
    await restoreBackup(merged, backup, 'merge');
    expect((await merged.listProfiles()).map((p) => p.name)).toEqual(['Ospite', 'Marco']);
    expect(await merged.listLessonProgress(guest.id)).toHaveLength(1);
    expect(await merged.listLessonProgress(profile.id)).toHaveLength(1);
  });

  it('rifiuta file che non sono un archivio valido, senza scrivere nulla', async () => {
    const { repo } = await populated();
    const good = await exportBackup(repo);
    const failing = (input: unknown): string[] => {
      const v = validateBackup(input);
      expect(v.ok).toBe(false);
      return v.ok ? [] : v.errors;
    };

    const notJson = parseBackupText('<score-partwise/>');
    expect(notJson).toEqual({ ok: false, errors: ['Il file non è un JSON valido.'] });
    expect(failing(null)[0]).toMatch(/non contiene un archivio/);
    expect(failing([good])[0]).toMatch(/non contiene un archivio/);
    expect(failing({ ...good, format: 'altro' })[0]).toMatch(/non è un'esportazione/);
    expect(failing({ ...good, schemaVersion: undefined })[0]).toMatch(/schemaVersion/);
    expect(failing({ ...good, schemaVersion: 99 })[0]).toMatch(/versione più recente/);
    expect(failing({ ...good, schemaVersion: 0 })[0]).toMatch(/non valida/);
    expect(failing({ ...good, attempts: undefined, instruments: 'x' })).toEqual([
      'Manca l\'elenco "instruments".',
      'Manca l\'elenco "attempts".',
    ]);
    // Dato orfano: appartiene a un profilo che non è nel file.
    expect(failing({ ...good, lessonProgress: [lesson('pro-fantasma', 'u1-l1')] })[0]).toMatch(/profilo che non è nel file/);
    expect(failing({ ...good, instruments: [{ ...good.instruments[0], lowest: 96, highest: 36 }] })[0]).toMatch(/estensione non valida/);
    expect(failing({ ...good, profiles: [{ ...good.profiles[0], ageBand: 'anziano' }] })[0]).toMatch(/fascia d'età/);
    expect(failing({ ...good, profiles: [good.profiles[0], good.profiles[0]] })[0]).toMatch(/duplicato/);
    expect(failing({ ...good, importedPieces: [{ ...good.importedPieces[0], score: { notes: 'x' } }] })[0]).toMatch(/spartito/);
    expect(failing({ ...good, attempts: [{ ...good.attempts[0], result: null }] })[0]).toMatch(/dati mancanti/);
    // L'archivio di partenza non è stato modificato dai controlli.
    expect(validateBackup(good).ok).toBe(true);
    expect(await exportBackup(repo, new Date(good.exportedAt))).toEqual(good);
  });
});
