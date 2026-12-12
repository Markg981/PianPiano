import type { Score } from '../music/model';
import { parseMusicXml } from '../music/musicxml/parse';
import { durationSeconds, hasBothHands } from '../music/timeline';

/**
 * Pacchetti di contenuti: una cartella con `manifest.json` e i file MusicXML dei brani.
 * Aggiungere un pacchetto non richiede modifiche al motore: basta una nuova cartella in
 * `src/content/packs/`. Il manifesto viene validato; i brani passano dallo stesso
 * importatore usato per i file dell'utente.
 */

export const PACK_FORMAT = 'piano-percorso-pack';
export const PACK_VERSION = 1;

export interface PackPieceEntry {
  id: string;
  /** Nome del file MusicXML nella cartella del pacchetto. */
  file: string;
  title: string;
  author: string;
  /** 1 = primissimi passi … 5 = fine del percorso base. */
  level: number;
  skills: string[];
  /** Da dove viene la melodia. */
  source: string;
  /** Licenza o motivo del pubblico dominio. */
  license: string;
  /** Chi ha scritto questa versione. */
  arrangement: string;
  description?: string;
  /** true se le mani sono state assegnate dall'autore del pacchetto (pentagramma 1 = destra, 2 = sinistra). */
  handsVerified?: boolean;
}

export interface PackManifest {
  format: typeof PACK_FORMAT;
  version: typeof PACK_VERSION;
  id: string;
  name: string;
  description?: string;
  pieces: PackPieceEntry[];
}

export type ManifestValidation = { ok: true; manifest: PackManifest } | { ok: false; errors: string[] };

const ID_RE = /^[a-z0-9-]+$/;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateManifest(input: unknown): ManifestValidation {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['Il manifesto non è un oggetto JSON.'] };
  }
  const m = input as Record<string, unknown>;
  if (m.format !== PACK_FORMAT) errors.push(`Campo "format" non valido: atteso "${PACK_FORMAT}".`);
  if (m.version !== PACK_VERSION) errors.push(`Versione del manifesto non supportata: attesa ${PACK_VERSION}.`);
  if (!isNonEmptyString(m.id) || !ID_RE.test(m.id)) {
    errors.push('Campo "id" del pacchetto mancante o non valido (solo minuscole, cifre e trattini).');
  }
  if (!isNonEmptyString(m.name)) errors.push('Campo "name" del pacchetto mancante.');
  if (m.description !== undefined && typeof m.description !== 'string') errors.push('Campo "description" non valido.');
  if (!Array.isArray(m.pieces) || m.pieces.length === 0) {
    errors.push('Il pacchetto non contiene brani.');
    return { ok: false, errors };
  }

  const seen = new Set<string>();
  m.pieces.forEach((raw, i) => {
    const where = `Brano ${i + 1}`;
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`${where}: voce non valida.`);
      return;
    }
    const p = raw as Record<string, unknown>;
    if (!isNonEmptyString(p.id) || !ID_RE.test(p.id)) {
      errors.push(`${where}: "id" mancante o non valido.`);
    } else if (seen.has(p.id)) {
      errors.push(`${where}: "id" duplicato (${p.id}).`);
    } else {
      seen.add(p.id);
    }
    if (!isNonEmptyString(p.file) || !p.file.endsWith('.musicxml') || /[\\/]/.test(p.file)) {
      errors.push(`${where}: "file" deve essere un nome di file .musicxml senza cartelle.`);
    }
    for (const field of ['title', 'author', 'source', 'license', 'arrangement'] as const) {
      if (!isNonEmptyString(p[field])) errors.push(`${where}: campo "${field}" mancante.`);
    }
    if (typeof p.level !== 'number' || !Number.isInteger(p.level) || p.level < 1 || p.level > 5) {
      errors.push(`${where}: "level" deve essere un intero da 1 a 5.`);
    }
    if (!Array.isArray(p.skills) || p.skills.some((s) => typeof s !== 'string')) {
      errors.push(`${where}: "skills" deve essere un elenco di testi.`);
    }
    if (p.description !== undefined && typeof p.description !== 'string') errors.push(`${where}: "description" non valida.`);
    if (p.handsVerified !== undefined && typeof p.handsVerified !== 'boolean') errors.push(`${where}: "handsVerified" non valido.`);
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, manifest: input as PackManifest };
}

/** Un brano come lo vede l'app, sia che venga da un pacchetto sia che sia stato importato. */
export interface LibraryPiece {
  /** `pacchetto/brano` per i pacchetti; id dell'importazione per i file dell'utente. */
  id: string;
  title: string;
  author: string;
  level: number | null;
  skills: string[];
  source: string;
  license: string;
  arrangement: string;
  description: string;
  packId: string | null;
  packName: string;
  origin: 'pack' | 'imported';
  format: 'musicxml' | 'midi';
  score: Score;
  twoHands: boolean;
  durationSec: number;
  measures: number;
}

export const SKILL_LABELS: Record<string, string> = {
  'note-vicine': 'Note vicine',
  ribattuti: 'Note ribattute',
  pause: 'Pause',
  accordi: 'Accordi',
  'due-mani': 'Due mani',
  'mano-sinistra': 'Mano sinistra',
  crome: 'Crome',
  legature: 'Legature di valore',
  punto: 'Note col punto',
  salti: 'Salti',
};

export function skillLabel(skill: string): string {
  return SKILL_LABELS[skill] ?? skill;
}

export interface LibraryBuild {
  pieces: LibraryPiece[];
  errors: string[];
}

function dirOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

/**
 * Costruisce la libreria a partire dai manifesti e dai file (percorso → contenuto).
 * Funzione pura: un pacchetto o un brano non valido produce un messaggio, non un blocco dell'app.
 */
export function buildLibrary(manifests: Array<{ path: string; data: unknown }>, files: Record<string, string>): LibraryBuild {
  const pieces: LibraryPiece[] = [];
  const errors: string[] = [];
  const packIds = new Set<string>();

  for (const { path, data } of [...manifests].sort((a, b) => a.path.localeCompare(b.path))) {
    const validation = validateManifest(data);
    if (!validation.ok) {
      errors.push(`Pacchetto ${path}: ${validation.errors.join(' ')}`);
      continue;
    }
    const manifest = validation.manifest;
    if (packIds.has(manifest.id)) {
      errors.push(`Pacchetto ${path}: id "${manifest.id}" già usato da un altro pacchetto.`);
      continue;
    }
    packIds.add(manifest.id);
    const dir = dirOf(path);

    for (const entry of manifest.pieces) {
      const xml = files[`${dir}/${entry.file}`];
      if (xml === undefined) {
        errors.push(`Pacchetto ${manifest.id}: file mancante "${entry.file}".`);
        continue;
      }
      try {
        let score = parseMusicXml(xml, { fallbackTitle: entry.title });
        if (entry.handsVerified) {
          score = {
            ...score,
            staves: score.staves.map((s) => ({ ...s, handSource: 'explicit' as const })),
            issues: score.issues.filter((i) => i.code !== 'hands-assumed'),
          };
        }
        pieces.push({
          id: `${manifest.id}/${entry.id}`,
          title: entry.title,
          author: entry.author,
          level: entry.level,
          skills: entry.skills,
          source: entry.source,
          license: entry.license,
          arrangement: entry.arrangement,
          description: entry.description ?? '',
          packId: manifest.id,
          packName: manifest.name,
          origin: 'pack',
          format: 'musicxml',
          score,
          twoHands: hasBothHands(score),
          durationSec: durationSeconds(score),
          measures: score.measures.length,
        });
      } catch (err) {
        errors.push(`Pacchetto ${manifest.id}, brano "${entry.title}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  return { pieces, errors };
}

/** Prefisso degli id dei brani importati dall'utente: non può coincidere con un pacchetto. */
export const IMPORTED_PREFIX = 'imported/';

/** Un file importato dall'utente, visto come brano della libreria. */
export function libraryPieceFromImported(item: {
  id: string;
  title: string;
  format: 'musicxml' | 'midi';
  fileName: string;
  score: Score;
}): LibraryPiece {
  return {
    id: `${IMPORTED_PREFIX}${item.id}`,
    title: item.title,
    author: item.score.composer ?? 'Autore non indicato',
    level: null,
    skills: [],
    source: `File locale: ${item.fileName}`,
    license: 'File dell’utente: resta su questo dispositivo',
    arrangement: 'Non verificato dall’app',
    description: '',
    packId: null,
    packName: 'Importati',
    origin: 'imported',
    format: item.format,
    score: item.score,
    twoHands: hasBothHands(item.score),
    durationSec: durationSeconds(item.score),
    measures: item.score.measures.length,
  };
}

let cached: LibraryBuild | null = null;

/** Carica tutti i pacchetti inclusi nell'app (una sola volta). */
export function loadPacks(): LibraryBuild {
  if (cached) return cached;
  const manifestModules = import.meta.glob('./packs/*/manifest.json', { eager: true, import: 'default' }) as Record<
    string,
    unknown
  >;
  const fileModules = import.meta.glob('./packs/*/*.musicxml', { eager: true, query: '?raw', import: 'default' }) as Record<
    string,
    string
  >;
  cached = buildLibrary(
    Object.entries(manifestModules).map(([path, data]) => ({ path, data })),
    fileModules,
  );
  return cached;
}
