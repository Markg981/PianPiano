import { ImportError } from '../music/musicxml/parse';
import { isAudioAnalysis, type AudioAnalysis } from './arrange';
import { mark, tr } from '../i18n';

/** Dialogo con il servizio locale (`npm run audio`). L'audio passa solo da un programma all'altro sullo stesso computer. */

export const AUDIO_SERVICE = 'http://localhost:8766';
export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wma', 'aif', 'aiff', 'webm', 'mp4'];
export const MAX_AUDIO_BYTES = 200 * 1024 * 1024;

export function isAudioFile(file: { name: string; type?: string }): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return AUDIO_EXTENSIONS.includes(ext) || (!!file.type && file.type.startsWith('audio/') && !/midi/.test(file.type));
}

export async function audioServiceReady(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await fetcher(`${AUDIO_SERVICE}/health`, { signal: AbortSignal.timeout(2500) });
    return r.ok && ((await r.json()) as { service?: string }).service?.endsWith('-audio') === true;
  } catch {
    return false;
  }
}

const OFFLINE = tr('Il servizio audio non risponde. Avvialo con «npm run audio» nella cartella di PianPiano, poi riprova.');

/**
 * Il servizio audio è un programma a parte e scrive in italiano. Queste sono le sue frasi, così
 * come le manda: i passi dell'analisi e i messaggi d'errore. `{0}` sta per un valore qualsiasi.
 */
const SERVICE_PHRASES = [
  mark('Leggo il file'),
  mark('Carico il modello del pianoforte'),
  mark('Riconosco le note'),
  mark('Cerco il battito'),
  mark('Scarico il modello che separa la voce (solo la prima volta)'),
  mark('Separo la voce dagli strumenti'),
  mark('Riconosco gli accordi'),
  mark('Trascrivo la melodia cantata'),
  mark('Trascrivo la melodia'),
  mark('Finito'),
  mark('La lettura del file audio ha richiesto troppo tempo.'),
  mark('Il file non contiene audio leggibile, oppure dura meno di un secondo.'),
  mark('Il brano dura più di {0} minuti: taglialo e riprova.'),
  mark('Il file è silenzioso.'),
  mark('Non riesco a scaricare il modello che separa la voce (serve internet solo la prima volta): {0}'),
  mark('Il modello scaricato non corrisponde a quello atteso: riprova più tardi.'),
  mark('Non ho riconosciuto note di pianoforte in questo file.'),
  mark('Non ho riconosciuto una melodia né degli accordi in questo file.'),
  mark("Errore imprevisto durante l'analisi ({0}). I dettagli sono nella finestra del servizio."),
  mark('Richiesta non consentita.'),
  mark('Analisi non trovata.'),
  mark('Indirizzo sconosciuto.'),
  mark('Richiesta non valida.'),
  mark('Il file supera {0} MB.'),
  mark('Sto già analizzando un altro file: aspetta che finisca o annullalo.'),
].map((phrase) => ({
  phrase,
  match: new RegExp(`^${phrase.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d+\}/g, '(.+)')}$`, 's'),
}));

/**
 * Una frase del servizio audio, detta nella lingua dell'app. Una frase che non è in elenco (per
 * esempio di una versione più nuova del servizio) resta com'è: meglio in italiano che nascosta.
 */
export function serviceText(text: string): string {
  for (const { phrase, match } of SERVICE_PHRASES) {
    const found = match.exec(text);
    if (found) return tr(phrase, ...found.slice(1));
  }
  return text;
}

const said = (message: unknown, otherwise: string) => (message === undefined || message === null ? otherwise : serviceText(String(message)));

export async function analyseAudio(
  file: Blob,
  mode: 'piano' | 'song',
  onProgress: (step: string, progress: number) => void,
  signal: AbortSignal,
  { fetcher = fetch, pollMs = 500 }: { fetcher?: typeof fetch; pollMs?: number } = {},
): Promise<AudioAnalysis> {
  if (file.size > MAX_AUDIO_BYTES) throw new ImportError('too-large', tr('Il file audio supera i 200 MB.'));
  const call = async (path: string, init?: RequestInit) => {
    let r: Response;
    try {
      r = await fetcher(AUDIO_SERVICE + path, init);
    } catch (err) {
      if (signal.aborted) throw err;
      throw new ImportError('unsupported-format', OFFLINE);
    }
    const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new ImportError('unsupported-format', said(body.message, OFFLINE));
    return body;
  };
  const { id } = await call(`/jobs?mode=${mode}`, { method: 'POST', body: file, signal, headers: { 'Content-Type': 'application/octet-stream' } });
  try {
    for (;;) {
      signal.throwIfAborted();
      const job = await call(`/jobs/${id}`, { signal });
      if (job.state === 'done') {
        if (!isAudioAnalysis(job.result)) throw new ImportError('unsupported-format', tr('Il servizio audio ha risposto in modo inatteso: riavvialo e riprova.'));
        return job.result;
      }
      if (job.state !== 'running') throw new ImportError('unsupported-format', said(job.message, tr('Analisi interrotta.')));
      onProgress(serviceText(String(job.step)), Number(job.progress) || 0);
      await new Promise((r) => setTimeout(r, pollMs));
    }
  } catch (err) {
    if (signal.aborted) void fetcher(`${AUDIO_SERVICE}/jobs/${id}`, { method: 'DELETE' }).catch(() => undefined);
    throw err;
  }
}
