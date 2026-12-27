/// <reference lib="webworker" />
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import { env, ready, setBackend, tensor3d, type Tensor } from '@tensorflow/tfjs-core';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import plain from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url';
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url';
import modelUrl from './model/basic-pitch.json?url';
import weightsUrl from './model/basic-pitch.bin?url';
import { analyseSamples, type PitchModel } from './analyse';
import { WINDOW } from './notes';
import type { WorkerReply, WorkerRequest } from './device';

/**
 * L'analisi gira qui, fuori dalla pagina: lo schermo resta fluido e si può interrompere in ogni
 * momento. Il modello usa WebAssembly, che c'è in tutti i browser recenti, telefoni compresi.
 */
const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: WorkerReply) => scope.postMessage(m);

async function openModel(): Promise<PitchModel> {
  // I thread richiederebbero intestazioni che un sito statico non può mandare.
  env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
  setWasmPaths({ 'tfjs-backend-wasm.wasm': plain, 'tfjs-backend-wasm-simd.wasm': simd, 'tfjs-backend-wasm-threaded-simd.wasm': simd });
  await setBackend('wasm');
  await ready();
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const [json, weights] = await Promise.all([get(modelUrl).then((r) => r.json()), get(weightsUrl).then((r) => r.arrayBuffer())]);
  const model = await loadGraphModel({
    load: async () => ({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest.flatMap((g: { weights: unknown[] }) => g.weights),
      weightData: weights,
      format: json.format,
      signature: json.signature,
    }),
  });
  return async (window) => {
    const input = tensor3d(window, [1, WINDOW, 1]);
    const [f, o] = model.execute(input, ['Identity_1', 'Identity_2']) as Tensor[];
    const [frames, onsets] = await Promise.all([f.data(), o.data()]);
    for (const t of [input, f, o]) t.dispose();
    return { frames: frames as Float32Array, onsets: onsets as Float32Array };
  };
}

scope.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
    const model = await openModel();
    const result = await analyseSamples(e.data.samples, e.data.mode, model, (step, progress) => send({ type: 'progress', step, progress }));
    send(typeof result === 'string' ? { type: 'failure', reason: result } : { type: 'done', result });
  } catch (err) {
    send({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
