import { APP_INFO } from '../config';
import type { Repository } from './repository';
import type { BackupData } from './types';
import { tr } from '../i18n';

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
  if (!isObj(input)) return { ok: false, errors: [tr('Il file non contiene un archivio di PianPiano.')] };
  if (input.format !== APP_INFO.exportFormat && !APP_INFO.oldExportFormats.includes(String(input.format))) {
    return { ok: false, errors: [tr('Il file non è un\'esportazione di PianPiano (campo "format" mancante o diverso).')] };
  }
  if (!isNum(input.schemaVersion) || !Number.isInteger(input.schemaVersion)) {
    return { ok: false, errors: [tr('Manca la versione dello schema ("schemaVersion").')] };
  }
  if (input.schemaVersion > APP_INFO.schemaVersion) {
    return {
      ok: false,
      errors: [
        tr('Il file è stato creato da una versione più recente dell\'app (schema {0}, questa versione legge fino allo schema {1}).', input.schemaVersion, APP_INFO.schemaVersion),
      ],
    };
  }
  if (input.schemaVersion < 1) return { ok: false, errors: [tr('Versione dello schema non valida.')] };

  for (const section of SECTIONS) {
    if (!Array.isArray(input[section])) errors.push(tr('Manca l\'elenco "{0}".', section));
  }
  if (errors.length) return { ok: false, errors };

  const profileIds = new Set<string>();
  (input.profiles as unknown[]).forEach((p, i) => {
    if (!isObj(p) || !isStr(p.id) || typeof p.name !== 'string') return void errors.push(tr('Profilo {0}: mancano "id" o "name".', i + 1));
    if (p.ageBand !== 'little' && p.ageBand !== 'child' && p.ageBand !== 'teen' && p.ageBand !== 'adult') {
      return void errors.push(tr('Profilo {0}: fascia d\'età non valida.', i + 1));
    }
    if (!isObj(p.prefs) || !Array.isArray(p.favorites)) return void errors.push(tr('Profilo {0}: preferenze o preferiti mancanti.', i + 1));
    if (profileIds.has(p.id)) return void errors.push(tr('Profilo {0}: identificatore duplicato.', i + 1));
    profileIds.add(p.id);
  });

  const owned = (section: string, v: unknown, i: number): v is Record<string, unknown> => {
    if (!isObj(v) || !isStr(v.profileId)) {
      errors.push(tr('{0} {1}: record non valido.', section, i + 1));
      return false;
    }
    if (!profileIds.has(v.profileId)) {
      errors.push(tr('{0} {1}: appartiene a un profilo che non è nel file.', section, i + 1));
      return false;
    }
    return true;
  };

  (input.instruments as unknown[]).forEach((v, i) => {
    if (!owned(tr('Strumento'), v, i)) return;
    if (!isStr(v.id) || !isMidi(v.lowest) || !isMidi(v.highest) || v.highest <= v.lowest) {
      errors.push(tr('Strumento {0}: estensione non valida.', i + 1));
    }
  });
  (input.lessonProgress as unknown[]).forEach((v, i) => {
    if (owned(tr('Lezione'), v, i) && !isStr(v.lessonId)) errors.push(tr('Lezione {0}: manca "lessonId".', i + 1));
  });
  (input.pieceProgress as unknown[]).forEach((v, i) => {
    if (owned(tr('Brano'), v, i) && !isStr(v.pieceId)) errors.push(tr('Brano {0}: manca "pieceId".', i + 1));
  });
  (input.attempts as unknown[]).forEach((v, i) => {
    if (owned(tr('Tentativo'), v, i) && (!isStr(v.id) || !isObj(v.result) || !isNum(v.at))) {
      errors.push(tr('Tentativo {0}: dati mancanti.', i + 1));
    }
  });
  (input.importedPieces as unknown[]).forEach((v, i) => {
    if (!owned(tr('Brano importato'), v, i)) return;
    const score = v.score;
    if (!isStr(v.id) || !isObj(score) || !Array.isArray(score.notes) || !Array.isArray(score.measures)) {
      errors.push(tr('Brano importato {0}: spartito mancante o non valido.', i + 1));
    }
  });

  // Sezione facoltativa: i file esportati prima delle registrazioni restano validi.
  if (input.recordings !== undefined && !Array.isArray(input.recordings)) errors.push(tr('Registrazioni: elenco non valido.'));
  else {
    ((input.recordings ?? []) as unknown[]).forEach((v, i) => {
      if (!owned(tr('Registrazione'), v, i)) return;
      const notes = v.notes;
      if (!isStr(v.id) || !Array.isArray(notes) || !notes.every((n) => Array.isArray(n) && n.length === 4 && n.every(isNum))) {
        errors.push(tr('Registrazione {0}: note non valide.', i + 1));
      }
    });
  }

  if (errors.length) return { ok: false, errors: errors.slice(0, 12) };
  return { ok: true, data: input as unknown as BackupData };
}

/** Legge il testo di un file di esportazione. */
export function parseBackupText(text: string): BackupValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: [tr('Il file non è un JSON valido.')] };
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
      recordings: data.recordings,
    },
    mode === 'replace',
  );
}

export function backupFileName(now = new Date()): string {
  const d = now.toISOString().slice(0, 10);
  return `pianpiano-${d}.json`;
}
