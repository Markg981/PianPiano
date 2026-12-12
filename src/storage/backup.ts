import { APP_INFO } from '../config';
import type { Repository } from './repository';
import type { BackupData } from './types';

export type BackupValidation = { ok: true; data: BackupData } | { ok: false; errors: string[] };

/** Esporta tutti i dati locali in un oggetto serializzabile in JSON. */
export async function exportBackup(repo: Repository, now = new Date()): Promise<BackupData> {
  const dump = await repo.dumpAll();
  return {
    format: APP_INFO.exportFormat,
    schemaVersion: APP_INFO.schemaVersion,
    exportedAt: now.toISOString(),
    ...dump,
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isStr(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}
function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isMidi(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 127;
}

const SECTIONS = ['profiles', 'instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces'] as const;

/**
 * Controlla un file di esportazione prima di ripristinarlo: formato, versione dello schema,
 * forma minima di ogni record e riferimenti tra record (ogni dato deve appartenere a un
 * profilo presente nel file). Non modifica nulla.
 */
export function validateBackup(input: unknown): BackupValidation {
  const errors: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ['Il file non contiene un archivio di Piano Percorso.'] };
  if (input.format !== APP_INFO.exportFormat) {
    return { ok: false, errors: ['Il file non è un\'esportazione di Piano Percorso (campo "format" mancante o diverso).'] };
  }
  if (!isNum(input.schemaVersion) || !Number.isInteger(input.schemaVersion)) {
    return { ok: false, errors: ['Manca la versione dello schema ("schemaVersion").'] };
  }
  if (input.schemaVersion > APP_INFO.schemaVersion) {
    return {
      ok: false,
      errors: [
        `Il file è stato creato da una versione più recente dell'app (schema ${input.schemaVersion}, questa versione legge fino allo schema ${APP_INFO.schemaVersion}).`,
      ],
    };
  }
  if (input.schemaVersion < 1) return { ok: false, errors: ['Versione dello schema non valida.'] };

  for (const section of SECTIONS) {
    if (!Array.isArray(input[section])) errors.push(`Manca l'elenco "${section}".`);
  }
  if (errors.length) return { ok: false, errors };

  const profileIds = new Set<string>();
  (input.profiles as unknown[]).forEach((p, i) => {
    if (!isObj(p) || !isStr(p.id) || typeof p.name !== 'string') return void errors.push(`Profilo ${i + 1}: mancano "id" o "name".`);
    if (p.ageBand !== 'child' && p.ageBand !== 'teen' && p.ageBand !== 'adult') {
      return void errors.push(`Profilo ${i + 1}: fascia d'età non valida.`);
    }
    if (!isObj(p.prefs) || !Array.isArray(p.favorites)) return void errors.push(`Profilo ${i + 1}: preferenze o preferiti mancanti.`);
    if (profileIds.has(p.id)) return void errors.push(`Profilo ${i + 1}: identificatore duplicato.`);
    profileIds.add(p.id);
  });

  const owned = (section: string, v: unknown, i: number): v is Record<string, unknown> => {
    if (!isObj(v) || !isStr(v.profileId)) {
      errors.push(`${section} ${i + 1}: record non valido.`);
      return false;
    }
    if (!profileIds.has(v.profileId)) {
      errors.push(`${section} ${i + 1}: appartiene a un profilo che non è nel file.`);
      return false;
    }
    return true;
  };

  (input.instruments as unknown[]).forEach((v, i) => {
    if (!owned('Strumento', v, i)) return;
    if (!isStr(v.id) || !isMidi(v.lowest) || !isMidi(v.highest) || v.highest <= v.lowest) {
      errors.push(`Strumento ${i + 1}: estensione non valida.`);
    }
  });
  (input.lessonProgress as unknown[]).forEach((v, i) => {
    if (owned('Lezione', v, i) && !isStr(v.lessonId)) errors.push(`Lezione ${i + 1}: manca "lessonId".`);
  });
  (input.pieceProgress as unknown[]).forEach((v, i) => {
    if (owned('Brano', v, i) && !isStr(v.pieceId)) errors.push(`Brano ${i + 1}: manca "pieceId".`);
  });
  (input.attempts as unknown[]).forEach((v, i) => {
    if (owned('Tentativo', v, i) && (!isStr(v.id) || !isObj(v.result) || !isNum(v.at))) {
      errors.push(`Tentativo ${i + 1}: dati mancanti.`);
    }
  });
  (input.importedPieces as unknown[]).forEach((v, i) => {
    if (!owned('Brano importato', v, i)) return;
    const score = v.score;
    if (!isStr(v.id) || !isObj(score) || !Array.isArray(score.notes) || !Array.isArray(score.measures)) {
      errors.push(`Brano importato ${i + 1}: spartito mancante o non valido.`);
    }
  });

  if (errors.length) return { ok: false, errors: errors.slice(0, 12) };
  return { ok: true, data: input as unknown as BackupData };
}

/** Legge il testo di un file di esportazione. */
export function parseBackupText(text: string): BackupValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Il file non è un JSON valido.'] };
  }
  return validateBackup(parsed);
}

/**
 * Ripristina un archivio validato. 'replace' sostituisce tutti i dati presenti,
 * 'merge' aggiunge i profili del file a quelli esistenti (stesso identificatore = sovrascritto).
 */
export async function restoreBackup(repo: Repository, data: BackupData, mode: 'replace' | 'merge'): Promise<void> {
  await repo.writeAll(
    {
      profiles: data.profiles,
      instruments: data.instruments,
      lessonProgress: data.lessonProgress,
      pieceProgress: data.pieceProgress,
      attempts: data.attempts,
      importedPieces: data.importedPieces,
    },
    mode === 'replace',
  );
}

export function backupFileName(now = new Date()): string {
  const d = now.toISOString().slice(0, 10);
  return `piano-percorso-${d}.json`;
}
