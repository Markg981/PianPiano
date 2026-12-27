import { ImportError } from '../../music/musicxml/parse';
import { tr } from '../../i18n';
import type { AudioAnalysis } from '../arrange';
import type { DeviceFailure, DeviceStep } from './analyse';
import { SAMPLE_RATE } from './notes';

/** Trasforma un file audio in note qui, nel browser: niente computer e niente rete. */

export type WorkerRequest = { samples: Float32Array; mode: 'piano' | 'song' };
export type WorkerReply =
  | { type: 'progress'; step: DeviceStep; progress: number }
  | { type: 'done'; result: AudioAnalysis }
  | { type: 'failure'; reason: DeviceFailure }
  | { type: 'error'; message: string };

export const MAX_DEVICE_SECONDS = 600;

const STEPS: Record<DeviceStep, string> = {
  notes: tr('Riconosco le note'),
  beat: tr('Cerco il battito'),
  chords: tr('Riconosco gli accordi'),
  melody: tr('Trascrivo la melodia'),
};
const FAILURES: Record<DeviceFailure, string> = {
  'no-piano': tr('Non ho riconosciuto note di pianoforte in questo file.'),
  nothing: tr('Non ho riconosciuto una melodia né degli accordi in questo file.'),
};

/** Mono, 22 050 Hz, volume normalizzato: ciò che il modello si aspetta. */
export async function decodeMono(data: ArrayBuffer): Promise<Float32Array> {
  let buffer: AudioBuffer;
  try {
    // Il contesto fa anche il ricampionamento, con il filtro giusto.
    buffer = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data.slice(0));
  } catch {
    try {
      buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
    } catch {
      throw new ImportError('unsupported-format', tr('Questo browser non riesce a leggere il file audio. Prova con un MP3 o un WAV.'));
    }
  }
  if (buffer.duration > MAX_DEVICE_SECONDS) throw new ImportError('too-large', tr('Il brano dura più di {0} minuti: taglialo e riprova.', MAX_DEVICE_SECONDS / 60));
  if (buffer.duration < 1) throw new ImportError('unsupported-format', tr('Il file non contiene audio leggibile, oppure dura meno di un secondo.'));
  if (buffer.sampleRate !== SAMPLE_RATE) {
    const ctx = new OfflineAudioContext(1, Math.ceil(buffer.duration * SAMPLE_RATE), SAMPLE_RATE);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
    buffer = await ctx.startRendering();
  }
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += d[i] / buffer.numberOfChannels;
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak < 1e-3) throw new ImportError('unsupported-format', tr('Il file è silenzioso.'));
  for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * 0.95;
  return out;
}

export async function analyseOnDevice(file: Blob, mode: 'piano' | 'song', onProgress: (step: string, progress: number) => void, signal: AbortSignal): Promise<AudioAnalysis> {
  onProgress(tr('Leggo il file'), 0);
  const samples = await decodeMono(await file.arrayBuffer());
  signal.throwIfAborted();
  onProgress(tr('Preparo il modello'), 0.02);
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<AudioAnalysis>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      const broken = () => reject(new ImportError('unsupported-format', tr('Questo dispositivo non è riuscito a completare l’analisi. Prova con un file più corto, oppure usa il servizio audio su un computer.')));
      worker.onerror = broken;
      worker.onmessage = (e: MessageEvent<WorkerReply>) => {
        const m = e.data;
        if (m.type === 'progress') onProgress(STEPS[m.step], m.progress);
        else if (m.type === 'done') resolve(m.result);
        else if (m.type === 'failure') reject(new ImportError('unsupported-format', FAILURES[m.reason]));
        else {
          console.error(m.message);
          broken();
        }
      };
      worker.postMessage({ samples, mode } satisfies WorkerRequest, [samples.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
