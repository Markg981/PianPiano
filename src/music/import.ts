import { IMPORT_LIMITS } from '../config';
import type { Hand, Score } from './model';
import { parseMidiFile, type ParsedMidi } from './midi-file/parse';
import { unpackMxl } from './musicxml/mxl';
import { ImportError, parseMusicXml } from './musicxml/parse';
import { tr } from '../i18n';

/**
 * Punto d'ingresso unico per i file dell'utente. Tutto avviene sul dispositivo:
 * il file viene letto in memoria, validato e trasformato nel modello normalizzato.
 */

export type FileFormat = 'musicxml' | 'midi' | 'mxl' | 'pdf' | 'image' | 'unknown';

/** Estensioni proposte nella finestra di scelta del file. */
export const ACCEPTED_EXTENSIONS = '.musicxml,.mxl,.xml,.mid,.midi';

export const SUPPORTED_FORMATS_TEXT =
  tr('Formati supportati: MusicXML (.musicxml, .xml, .mxl), MIDI (.mid, .midi) e audio (MP3, WAV, M4A, FLAC, OGG…). MIDI e audio vengono trasformati in spartito.');

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((b, i) => bytes[i] === b);
}

function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

/** Riconosce il formato dal contenuto prima che dall'estensione. */
export function detectFormat(name: string, bytes: Uint8Array): FileFormat {
  const ext = extensionOf(name);
  if (startsWith(bytes, [0x4d, 0x54, 0x68, 0x64])) return 'midi'; // "MThd"
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf'; // "%PDF"
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) || startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image';
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'mxl'; // archivio ZIP
  if (ext === 'mxl') return 'mxl';
  if (ext === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic'].includes(ext)) return 'image';
  if (ext === 'mid' || ext === 'midi') return 'midi';
  if (ext === 'musicxml' || ext === 'xml') return 'musicxml';
  // Contenuto testuale che inizia come XML: si prova comunque come MusicXML.
  const head = decodeXml(bytes.subarray(0, 200)).trimStart();
  if (head.startsWith('<')) return 'musicxml';
  return 'unknown';
}

/** Decodifica il testo XML rispettando BOM UTF-8 e UTF-16. */
export function decodeXml(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function titleFromFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const clean = base.replace(/[_]+/g, ' ').trim();
  return clean || tr('Brano importato');
}

export type ImportOutcome =
  | { kind: 'musicxml'; title: string; score: Score }
  | { kind: 'midi'; title: string; parsed: ParsedMidi; suggested: Record<number, Hand> };

/**
 * Proposta iniziale traccia → mano, basata solo sull'altezza media delle note.
 * È una proposta: viene mostrata all'utente, che la conferma o la corregge.
 */
export function suggestHands(parsed: ParsedMidi): Record<number, Hand> {
  const tracks = [...parsed.tracks].sort((a, b) => b.averagePitch - a.averagePitch);
  const out: Record<number, Hand> = {};
  if (tracks.length === 0) return out;
  if (tracks.length === 1) {
    out[tracks[0].index] = tracks[0].averagePitch >= 60 ? 'R' : 'L';
    return out;
  }
  out[tracks[0].index] = 'R';
  out[tracks[1].index] = 'L';
  return out;
}

/** Come `importFromBytes`, ma apre anche i MusicXML compressi (.mxl), che vanno prima estratti. */
export async function openFile(name: string, bytes: Uint8Array): Promise<ImportOutcome> {
  if (bytes.length > IMPORT_LIMITS.maxFileBytes || detectFormat(name, bytes) !== 'mxl') return importFromBytes(name, bytes);
  return importFromBytes(name.replace(/\.[^.]*$/, '') + '.musicxml', await unpackMxl(bytes));
}

/** Legge un file dell'utente. Lancia `ImportError` con un messaggio da mostrare così com'è. */
export function importFromBytes(name: string, bytes: Uint8Array): ImportOutcome {
  if (bytes.length === 0) throw new ImportError('unsupported-format', tr('Il file è vuoto.'));
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) {
    const mb = (IMPORT_LIMITS.maxFileBytes / (1024 * 1024)).toFixed(0);
    throw new ImportError('too-large', tr('Il file supera il limite di {0} MB per l’importazione.', mb));
  }
  const format = detectFormat(name, bytes);
  const title = titleFromFileName(name);
  switch (format) {
    case 'musicxml': {
      const score = parseMusicXml(decodeXml(bytes), { fallbackTitle: title });
      return { kind: 'musicxml', title: score.title || title, score };
    }
    case 'midi': {
      const parsed = parseMidiFile(bytes);
      return { kind: 'midi', title, parsed, suggested: suggestHands(parsed) };
    }
    case 'mxl':
      throw new ImportError(
        'compressed-mxl',
        tr('Non riesco a leggere il MusicXML dentro questo archivio. Dal tuo programma di notazione esporta il brano come .musicxml e riprova.'),
      );
    case 'pdf':
      throw new ImportError(
        'unsupported-format',
        tr('Un PDF è un’immagine dello spartito: per renderlo interattivo servirebbe il riconoscimento ottico (OMR), che questa versione non include. ') +
          SUPPORTED_FORMATS_TEXT,
      );
    case 'image':
      throw new ImportError(
        'unsupported-format',
        tr('Foto e scansioni non possono diventare uno spartito interattivo senza riconoscimento ottico (OMR), che questa versione non include. ') +
          SUPPORTED_FORMATS_TEXT,
      );
    default:
      throw new ImportError('unsupported-format', tr('Formato non riconosciuto. {0}', SUPPORTED_FORMATS_TEXT));
  }
}

/** Messaggio leggibile per qualunque errore d'importazione. */
export function importErrorMessage(err: unknown): string {
  if (err instanceof ImportError) return err.message;
  return tr('Non è stato possibile leggere il file. Verifica che sia un MusicXML o un MIDI valido.');
}
