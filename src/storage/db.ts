import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AttemptRecord,
  ImportedPiece,
  InstrumentProfile,
  LearnerProfile,
  LessonProgress,
  PieceProgress,
  Recording,
} from './types';

/**
 * Nome di quando l'app si chiamava Pianova. Resta così apposta: è l'archivio di chi già la usa, e
 * rinominarlo vorrebbe dire copiare tutti i suoi dati senza alcun vantaggio visibile.
 */
export const DB_NAME = 'pianova';
/** Versione degli archivi IndexedDB (distinta dalla versione del formato di esportazione). */
export const DB_VERSION = 2;

export interface PianoDb extends DBSchema {
  profiles: { key: string; value: LearnerProfile };
  instruments: { key: string; value: InstrumentProfile; indexes: { byProfile: string } };
  lessonProgress: { key: [string, string]; value: LessonProgress; indexes: { byProfile: string } };
  pieceProgress: { key: [string, string]; value: PieceProgress; indexes: { byProfile: string } };
  attempts: { key: string; value: AttemptRecord; indexes: { byProfile: string } };
  importedPieces: { key: string; value: ImportedPiece; indexes: { byProfile: string } };
  recordings: { key: string; value: Recording; indexes: { byProfile: string } };
  meta: { key: string; value: unknown };
}

export type PianoDatabase = IDBPDatabase<PianoDb>;

export const STORE_NAMES = [
  'profiles',
  'instruments',
  'lessonProgress',
  'pieceProgress',
  'attempts',
  'importedPieces',
  'recordings',
  'meta',
] as const;

export function openPianoDb(name: string = DB_NAME): Promise<PianoDatabase> {
  return openDB<PianoDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('instruments')) {
        db.createObjectStore('instruments', { keyPath: 'id' }).createIndex('byProfile', 'profileId');
      }
      if (!db.objectStoreNames.contains('lessonProgress')) {
        db.createObjectStore('lessonProgress', { keyPath: ['profileId', 'lessonId'] }).createIndex('byProfile', 'profileId');
      }
      if (!db.objectStoreNames.contains('pieceProgress')) {
        db.createObjectStore('pieceProgress', { keyPath: ['profileId', 'pieceId'] }).createIndex('byProfile', 'profileId');
      }
      if (!db.objectStoreNames.contains('attempts')) {
        db.createObjectStore('attempts', { keyPath: 'id' }).createIndex('byProfile', 'profileId');
      }
      if (!db.objectStoreNames.contains('importedPieces')) {
        db.createObjectStore('importedPieces', { keyPath: 'id' }).createIndex('byProfile', 'profileId');
      }
      // Dalla versione 2.
      if (!db.objectStoreNames.contains('recordings')) {
        db.createObjectStore('recordings', { keyPath: 'id' }).createIndex('byProfile', 'profileId');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    },
  });
}
