import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it } from 'vitest';
import { exportBackup, validateBackup } from '../src/storage/backup';
import { createProfile, MAX_RECORDINGS_PER_PROFILE, Repository } from '../src/storage/repository';
import type { Recording } from '../src/storage/types';

const rec = (id: string, profileId: string, at = 1): Recording => ({ id, profileId, pieceId: null, title: 'x', at, durationSec: 1, notes: [[0, 1, 60, 80]] });
const profile = createProfile({ name: 'Prova', ageBand: 'adult', experience: 'none', goal: 'songs' });

it('un archivio creato prima delle registrazioni si apre e conserva tutto', async () => {
  const old = await openDB('vecchio', 1, {
    upgrade(db) {
      db.createObjectStore('profiles', { keyPath: 'id' });
      for (const s of ['instruments', 'attempts', 'importedPieces']) db.createObjectStore(s, { keyPath: 'id' }).createIndex('byProfile', 'profileId');
      db.createObjectStore('lessonProgress', { keyPath: ['profileId', 'lessonId'] }).createIndex('byProfile', 'profileId');
      db.createObjectStore('pieceProgress', { keyPath: ['profileId', 'pieceId'] }).createIndex('byProfile', 'profileId');
      db.createObjectStore('meta');
    },
  });
  await old.put('profiles', profile);
  await old.put('meta', { enabled: true }, 'ledSettings');
  old.close();
  const repo = await Repository.open('vecchio');
  expect(await repo.listProfiles()).toEqual([profile]);
  expect(await repo.getMeta('ledSettings')).toEqual({ enabled: true });
  await repo.saveRecording(rec('a', profile.id));
  expect(await repo.listRecordings(profile.id)).toHaveLength(1);
  const backup = await exportBackup(repo);
  expect(validateBackup(backup).ok).toBe(true);
  const { recordings, ...before } = backup;
  expect(recordings).toHaveLength(1);
  expect(validateBackup(before).ok).toBe(true);
  expect(validateBackup({ ...backup, recordings: [{ ...rec('a', profile.id), notes: ['x'] }] }).ok).toBe(false);
});

it('limite per profilo ed eliminazione insieme al profilo', async () => {
  const repo = await Repository.open('limite');
  await repo.saveProfile(profile);
  for (let i = 0; i < MAX_RECORDINGS_PER_PROFILE + 3; i++) await repo.saveRecording(rec(`r${i}`, profile.id, i));
  const list = await repo.listRecordings(profile.id);
  expect(list).toHaveLength(MAX_RECORDINGS_PER_PROFILE);
  expect(list[list.length - 1].at).toBe(3);
  await repo.deleteRecording('altro', 'r50');
  expect(await repo.listRecordings(profile.id)).toHaveLength(MAX_RECORDINGS_PER_PROFILE);
  await repo.deleteProfile(profile.id);
  expect(await repo.listRecordings(profile.id)).toEqual([]);
});
