import { difficultyOf } from '../music/difficulty';
import { upgradeMidiScore } from '../music/midi-file/parse';
import type { Score } from '../music/model';
import { parseMusicXml } from '../music/musicxml/parse';
import { durationSeconds, hasBothHands } from '../music/timeline';
import { fmt, tr } from '../i18n';

/**
 * Pacchetti di contenuti: una cartella con `manifest.json` e i file MusicXML dei brani.
 * Aggiungere un pacchetto non richiede modifiche al motore: basta una nuova cartella in
 * `src/content/packs/`. Il manifesto viene validato; i brani passano dallo stesso
 * importatore usato per i file dell'utente.
 */

export const PACK_FORMAT = 'pianpiano-pack';
/** Pacchetti fatti quando l'app si chiamava Pianova. */
const OLD_PACK_FORMAT = 'pianova-pack';
export const PACK_VERSION = 1;

export interface PackPieceEntry {
  id: string;
  /** Nome del file MusicXML nella cartella del pacchetto. */
  file: string;
  title: string;
  author: string;
  /** 1 = primissimi passi … 10 = brano da concerto. */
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
    return { ok: false, errors: [fmt('Il manifesto non è un oggetto JSON.')] };
  }
  const m = input as Record<string, unknown>;
  if (m.format !== PACK_FORMAT && m.format !== OLD_PACK_FORMAT) errors.push(fmt('Campo "format" non valido: atteso "{0}".', PACK_FORMAT));
  if (m.version !== PACK_VERSION) errors.push(fmt('Versione del manifesto non supportata: attesa {0}.', PACK_VERSION));
  if (!isNonEmptyString(m.id) || !ID_RE.test(m.id)) {
    errors.push(fmt('Campo "id" del pacchetto mancante o non valido (solo minuscole, cifre e trattini).'));
  }
  if (!isNonEmptyString(m.name)) errors.push(fmt('Campo "name" del pacchetto mancante.'));
  if (m.description !== undefined && typeof m.description !== 'string') errors.push(fmt('Campo "description" non valido.'));
  if (!Array.isArray(m.pieces) || m.pieces.length === 0) {
    errors.push(fmt('Il pacchetto non contiene brani.'));
    return { ok: false, errors };
  }

  const seen = new Set<string>();
  m.pieces.forEach((raw, i) => {
    const where = fmt('Brano {0}', i + 1);
    if (typeof raw !== 'object' || raw === null) {
      errors.push(fmt('{0}: voce non valida.', where));
      return;
    }
    const p = raw as Record<string, unknown>;
    if (!isNonEmptyString(p.id) || !ID_RE.test(p.id)) {
      errors.push(fmt('{0}: "id" mancante o non valido.', where));
    } else if (seen.has(p.id)) {
      errors.push(fmt('{0}: "id" duplicato ({1}).', where, p.id));
    } else {
      seen.add(p.id);
    }
    if (!isNonEmptyString(p.file) || !p.file.endsWith('.musicxml') || /[\\/]/.test(p.file)) {
      errors.push(fmt('{0}: "file" deve essere un nome di file .musicxml senza cartelle.', where));
    }
    for (const field of ['title', 'author', 'source', 'license', 'arrangement'] as const) {
      if (!isNonEmptyString(p[field])) errors.push(fmt('{0}: campo "{1}" mancante.', where, field));
    }
    if (typeof p.level !== 'number' || !Number.isInteger(p.level) || p.level < 1 || p.level > 10) {
      errors.push(fmt('{0}: "level" deve essere un intero da 1 a 10.', where));
    }
    if (!Array.isArray(p.skills) || p.skills.some((s) => typeof s !== 'string')) {
      errors.push(fmt('{0}: "skills" deve essere un elenco di testi.', where));
    }
    if (p.description !== undefined && typeof p.description !== 'string') errors.push(fmt('{0}: "description" non valida.', where));
    if (p.handsVerified !== undefined && typeof p.handsVerified !== 'boolean') errors.push(fmt('{0}: "handsVerified" non valido.', where));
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
  /** 1–10. Nei pacchetti lo decide l'autore, nei file dell'utente lo stima l'app. */
  level: number;
  levelEstimated: boolean;
  /** Perché è di questo livello. */
  levelReasons: string[];
  skills: string[];
  source: string;
  license: string;
  arrangement: string;
  description: string;
  packId: string | null;
  packName: string;
  origin: 'pack' | 'imported';
  format: 'musicxml' | 'midi' | 'audio';
  score: Score;
  twoHands: boolean;
  durationSec: number;
  measures: number;
}

export const SKILL_LABELS: Record<string, string> = {
  'note-vicine': tr('Note vicine'),
  ribattuti: tr('Note ribattute'),
  pause: tr('Pause'),
  accordi: tr('Accordi'),
  'due-mani': tr('Due mani'),
  'mano-sinistra': tr('Mano sinistra'),
  crome: tr('Crome'),
  legature: tr('Legature di valore'),
  punto: tr('Note col punto'),
  salti: tr('Salti'),
  scale: tr('Scale'),
  estensione: tr('Mano allargata'),
  'tasti-neri': tr('Tasti neri'),
  'tre-quarti': tr('Tempo in tre'),
  levare: tr('Levare'),
  legato: tr('Legato'),
  staccato: tr('Staccato'),
  minore: tr('Modo minore'),
  semicrome: tr('Semicrome'),
  'basso-albertino': tr('Basso albertino'),
  'punto-corto': tr('Ritmo puntato'),
  sincope: tr('Sincope'),
  'sei-ottavi': tr('Sei ottavi'),
  terzine: tr('Terzine'),
  'due-voci': tr('Due voci'),
  ritornelli: tr('Ritornelli'),
  'da-capo': tr('Da Capo'),
  dinamica: tr('Dinamica'),
  abbellimenti: tr('Abbellimenti'),
  rivolti: tr('Rivolti e cadenze'),
  'mani-indipendenti': tr('Mani indipendenti'),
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
      errors.push(fmt('Pacchetto {0}: {1}', path, validation.errors.join(' ')));
      continue;
    }
    const manifest = validation.manifest;
    if (packIds.has(manifest.id)) {
      errors.push(fmt('Pacchetto {0}: id "{1}" già usato da un altro pacchetto.', path, manifest.id));
      continue;
    }
    packIds.add(manifest.id);
    const dir = dirOf(path);

    for (const entry of manifest.pieces) {
      const xml = files[`${dir}/${entry.file}`];
      if (xml === undefined) {
        errors.push(fmt('Pacchetto {0}: file mancante "{1}".', manifest.id, entry.file));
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
          // Il manifesto è scritto in italiano: titoli e descrizioni passano dalle traduzioni come gli altri testi.
          title: tr(entry.title),
          author: tr(entry.author),
          level: entry.level,
          levelEstimated: false,
          levelReasons: difficultyOf(score).reasons,
          skills: entry.skills,
          source: tr(entry.source),
          license: tr(entry.license),
          arrangement: tr(entry.arrangement),
          description: entry.description ? tr(entry.description) : '',
          packId: manifest.id,
          packName: tr(manifest.name),
          origin: 'pack',
          format: 'musicxml',
          score,
          twoHands: hasBothHands(score),
          durationSec: durationSeconds(score),
          measures: score.measures.length,
        });
      } catch (err) {
        errors.push(fmt('Pacchetto {0}, brano "{1}": {2}', manifest.id, entry.title, err instanceof Error ? err.message : String(err)));
      }
    }
  }
  return { pieces, errors };
}

/** Prefisso degli id dei brani importati dall'utente: non può coincidere con un pacchetto. */
export const IMPORTED_PREFIX = 'imported/';

const upgraded = new WeakMap<Score, Score>();
/** I MIDI importati con le versioni precedenti ricevono lo spartito senza doverli reimportare. */
function readable(score: Score): Score {
  if (score.origin !== 'midi' || score.notated) return score;
  let next = upgraded.get(score);
  if (!next) {
    try {
      next = upgradeMidiScore(score);
    } catch {
      next = score;
    }
    upgraded.set(score, next);
  }
  return next;
}

/** Un file importato dall'utente, visto come brano della libreria. */
export function libraryPieceFromImported(item: {
  id: string;
  title: string;
  format: 'musicxml' | 'midi' | 'audio';
  fileName: string;
  score: Score;
}): LibraryPiece {
  const score = readable(item.score);
  const difficulty = difficultyOf(score);
  return {
    id: `${IMPORTED_PREFIX}${item.id}`,
    title: item.title,
    author: score.composer ?? tr('Autore non indicato'),
    level: difficulty.level,
    levelEstimated: true,
    levelReasons: difficulty.reasons,
    skills: difficulty.skills,
    source: tr('File locale: {0}', item.fileName),
    license: tr('File dell’utente: resta su questo dispositivo'),
    arrangement: tr('Non verificato dall’app'),
    description: '',
    packId: null,
    packName: tr('Importati'),
    origin: 'imported',
    format: item.format,
    score,
    twoHands: hasBothHands(score),
    durationSec: durationSeconds(score),
    measures: score.measures.length,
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
