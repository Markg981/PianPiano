/**
 * Banco di prova del riconoscimento dal microfono, senza microfono.
 *
 *   npx vite-node tools/mic-eval.ts export FILE.json     brani dell'app, per generare le esecuzioni
 *   npx vite-node tools/mic-eval.ts run CARTELLA [filtro]  fa ascoltare al riconoscitore i casi
 *
 * I casi (audio .f32 a 32 bit + .json con ciò che è stato suonato davvero) li genera
 * tools/mic-cases.py mescolando campioni di pianoforte, rumore, riverbero e disturbi.
 */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIC_CONFIG, PRACTICE_CONFIG } from '../src/config';
import { loadPacks } from '../src/content/packs';
import { TimedEngine } from '../src/engine/timed';
import { WaitEngine } from '../src/engine/wait';
import { MicDetector, type MicEvent } from '../src/mic/detector';
import type { PracticeStep } from '../src/music/model';
import { buildSteps, handOfStaff } from '../src/music/timeline';

interface Truth {
  t: number;
  midi: number;
  vel: number;
  dur: number;
  /** Nota suonata apposta sbagliata. */
  wrong?: boolean;
  /** Indice del passo a cui appartiene (modalità con note attese). */
  step?: number;
  /** Nota giusta suonata insieme a una sbagliata: l'accordo verrà ripetuto. */
  partial?: boolean;
}

interface Case {
  name: string;
  group: string;
  sr: number;
  mode: 'blind' | 'wait' | 'timed' | 'any' | 'noise';
  truth: Truth[];
  /** Note attese, passo per passo. */
  steps?: number[][];
  bpm?: number;
  /** Battito di ogni passo (solo «timed»). */
  beats?: number[];
  range?: [number, number];
  /** Note attese mentre si ascolta solo disturbo. */
  hints?: number[];
  sensitivity?: number;
  /** Lo stesso audio di un altro caso. */
  audio?: string;
  /** Clic del metronomo dell'app (istante e frequenza): l'app li annuncia al riconoscitore. */
  clicks?: Array<{ t: number; f: number }>;
}

async function exportPieces(file: string): Promise<void> {
  // Il lettore MusicXML usa il DOMParser del browser: qui lo presta jsdom (che non ha tipi propri).
  const jsdom = (await import('jsdom' as string)) as { JSDOM: new (html: string) => { window: { DOMParser: unknown } } };
  (globalThis as { DOMParser?: unknown }).DOMParser = new jsdom.JSDOM('').window.DOMParser;
  const lib = loadPacks();
  const out = lib.pieces.map((p) => ({
    id: p.id,
    title: p.title,
    level: p.level,
    bpm: p.score.tempoBpm,
    totalBeats: p.score.totalBeats,
    notes: p.score.notes
      .filter((n) => !n.rest && !n.tieStop && n.midi !== undefined)
      .map((n) => ({ onset: n.onset, dur: n.soundingDuration, midi: n.midi, hand: handOfStaff(p.score, n.staff) })),
    steps: buildSteps(p.score, 'both')
      .filter((s) => !s.isRest)
      .map((s) => ({ onset: s.onset, midis: s.midis })),
  }));
  writeFileSync(file, JSON.stringify(out));
  console.log(`${out.length} brani in ${file}`);
}

function load(dir: string, name: string): { info: Case; audio: Float32Array } {
  const info = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Case;
  const buf = readFileSync(join(dir, `${info.audio ?? name}.f32`));
  return { info, audio: new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2) };
}

const BLOCK = 1024;

/** Fa scorrere l'audio a blocchi come farà il browser; `tick` viene chiamato prima di ogni blocco. */
function listen(det: MicDetector, audio: Float32Array, tick: (sample: number) => void, onEvent: (e: MicEvent) => void): void {
  for (let at = 0; at < audio.length; at += BLOCK) {
    tick(at);
    for (const e of det.push(audio.subarray(at, Math.min(audio.length, at + BLOCK)))) onEvent(e);
  }
}

function fakeSteps(steps: number[][], beats?: number[]): PracticeStep[] {
  return steps.map((midis, index) => ({
    id: `s${index}`,
    index,
    onset: beats ? beats[index] : index,
    measureIndex: Math.floor(index / 4),
    measureNumber: Math.floor(index / 4) + 1,
    midis: [...midis].sort((a, b) => a - b),
    noteIds: [],
    isRest: false,
    duration: 1,
    hands: {},
    fingerings: {},
  }));
}

interface Tally {
  cases: number;
  notes: number;
  hit: number;
  miss: number;
  /** Riconosciuta una nota diversa al posto di quella suonata. */
  swapped: number;
  /** Note riconosciute dove non c'era nulla. */
  extra: number;
  /** Con note attese: «sbagliato» segnalato su una nota giusta. */
  falseWrong: number;
  /** Note sbagliate apposta: segnalate / accettate come giuste. */
  wrongTotal: number;
  wrongFlagged: number;
  wrongAccepted: number;
  /** Ciclo chiuso con il motore vero: brani finiti / passi fatti. */
  finished: number;
  stepsDone: number;
  stepsTotal: number;
  engineWrong: number;
  /** Passi che l'allievo avrebbe dovuto ripetere perché non sentiti. */
  forced: number;
  /** Disturbi con note attese: falsi allarmi che erano proprio una nota attesa. */
  noiseAccepted: number;
  lateMs: number[];
  offMs: number[];
  seconds: number;
  failures: string[];
}

function tally(): Tally {
  return { cases: 0, notes: 0, hit: 0, miss: 0, swapped: 0, extra: 0, falseWrong: 0, wrongTotal: 0, wrongFlagged: 0, wrongAccepted: 0, finished: 0, stepsDone: 0, stepsTotal: 0, engineWrong: 0, forced: 0, noiseAccepted: 0, lateMs: [], offMs: [], seconds: 0, failures: [] };
}

function detector(info: Case): MicDetector {
  const det = new MicDetector({ sampleRate: info.sr, lowest: info.range?.[0] ?? 21, highest: info.range?.[1] ?? 108, sensitivity: info.sensitivity ?? 0.5 });
  // Come farà l'app: per ogni clic, le sue righe (onda quadra: armoniche dispari) non contano per un attimo.
  for (const c of info.clicks ?? []) det.maskTones(Math.round((c.t - 0.03) * info.sr), Math.round((c.t + 0.12) * info.sr), [c.f, c.f * 3, c.f * 5]);
  return det;
}

interface Heard {
  midi: number;
  /** Momento dell'attacco secondo il riconoscitore, in secondi. */
  t: number;
  /** Momento in cui la nota è stata comunicata, in secondi. */
  told: number;
  expected: boolean;
}

function runBlind(info: Case, audio: Float32Array, sum: Tally, verbose: boolean): void {
  const det = detector(info);
  if (info.mode === 'any') det.setExpected({ midis: [], any: true });
  if (info.mode === 'noise' && info.hints) det.setExpected({ midis: info.hints });
  const heard: Heard[] = [];
  let now = 0;
  listen(det, audio, (s) => (now = s + BLOCK), (e) => e.type === 'noteOn' && heard.push({ midi: e.midi, t: e.sample / info.sr, told: now / info.sr, expected: e.expected }));
  sum.seconds += audio.length / info.sr;
  if (info.mode === 'noise') {
    sum.extra += heard.length;
    sum.noiseAccepted += heard.filter((h) => h.expected).length;
    if (verbose && heard.length > 0) sum.failures.push(`${info.name}: ${heard.length} note dal nulla (${heard.slice(0, 8).map((h) => `${h.midi}@${h.t.toFixed(2)}`).join(' ')})`);
    return;
  }
  const used = new Set<number>();
  // Le note di un accordo condividono l'attacco: prima si cercano le corrispondenze esatte.
  for (const tr of info.truth) {
    sum.notes++;
    const exact = heard.findIndex((h, i) => !used.has(i) && Math.abs(h.t - tr.t) < 0.09 && (info.mode === 'any' || h.midi === tr.midi));
    if (exact >= 0) {
      used.add(exact);
      sum.hit++;
      sum.offMs.push((heard[exact].t - tr.t) * 1000);
      sum.lateMs.push((heard[exact].told - tr.t) * 1000);
      continue;
    }
    const near = heard.findIndex((h, i) => !used.has(i) && Math.abs(h.t - tr.t) < 0.09);
    if (near >= 0 && info.truth.filter((o) => Math.abs(o.t - tr.t) < 0.05).length === 1) {
      used.add(near);
      sum.swapped++;
      if (verbose) sum.failures.push(`${info.name}: ${tr.midi}@${tr.t.toFixed(2)} sentita come ${heard[near].midi}`);
    } else {
      sum.miss++;
      if (verbose) sum.failures.push(`${info.name}: ${tr.midi}@${tr.t.toFixed(2)} non sentita`);
    }
  }
  heard.forEach((h, i) => {
    if (used.has(i)) return;
    sum.extra++;
    if (verbose) sum.failures.push(`${info.name}: ${h.midi}@${h.t.toFixed(2)} in più`);
  });
}

/**
 * Note attese «guidate»: per ogni passo il riconoscitore sa che cosa aspettarsi, come se tutte le
 * note precedenti fossero state sentite. Misura nota per nota senza che un errore trascini i successivi.
 */
function runGuided(info: Case, audio: Float32Array, sum: Tally, verbose: boolean): void {
  const det = detector(info);
  const steps = info.steps!;
  const stepTime: number[] = steps.map((_, i) => Math.min(...info.truth.filter((t) => t.step === i && !t.wrong && !t.partial).map((t) => t.t)));
  const heard: Heard[] = [];
  let current = 0;
  let got = new Set<number>();
  let now = 0;
  det.setExpected({ midis: steps[0] });
  const advance = () => {
    current++;
    got = new Set();
    det.setExpected(current < steps.length ? { midis: steps[current] } : null);
  };
  listen(
    det,
    audio,
    (s) => {
      now = s + BLOCK;
      // Se il passo non viene sentito entro 0,35 s si va avanti lo stesso: l'errore non trascina i successivi.
      while (current < steps.length && s / info.sr >= stepTime[current] + 0.35) advance();
    },
    (e) => {
      if (e.type !== 'noteOn') return;
      heard.push({ midi: e.midi, t: e.sample / info.sr, told: now / info.sr, expected: e.expected });
      if (current < steps.length && e.expected && steps[current].includes(e.midi)) {
        got.add(e.midi);
        if (got.size === steps[current].length) advance();
      }
    },
  );
  sum.seconds += audio.length / info.sr;
  const used = new Set<number>();
  for (const tr of info.truth) {
    const mine = heard.findIndex((h, i) => !used.has(i) && Math.abs(h.t - tr.t) < 0.09 && h.midi === tr.midi);
    if (tr.wrong) {
      sum.wrongTotal++;
      if (mine >= 0) {
        used.add(mine);
        sum.wrongFlagged++;
      }
      // Una nota sbagliata accettata come se fosse quella attesa.
      const accepted = heard.findIndex((h, i) => !used.has(i) && Math.abs(h.t - tr.t) < 0.09 && h.expected);
      if (accepted >= 0) {
        used.add(accepted);
        sum.wrongAccepted++;
        if (verbose) sum.failures.push(`${info.name}: ${tr.midi}@${tr.t.toFixed(2)} sbagliata ma accettata come ${heard[accepted].midi}`);
      }
      continue;
    }
    sum.notes++;
    if (mine >= 0) {
      used.add(mine);
      sum.hit++;
      sum.offMs.push((heard[mine].t - tr.t) * 1000);
      sum.lateMs.push((heard[mine].told - tr.t) * 1000);
    } else {
      sum.miss++;
      if (verbose) sum.failures.push(`${info.name}: ${tr.midi}@${tr.t.toFixed(2)} (passo ${tr.step}) non sentita`);
    }
  }
  heard.forEach((h, i) => {
    if (used.has(i)) return;
    if (h.expected) sum.extra++;
    else sum.falseWrong++;
    if (verbose) sum.failures.push(`${info.name}: ${h.midi}@${h.t.toFixed(2)} ${h.expected ? 'accettata senza essere suonata' : 'segnalata sbagliata'}`);
  });
}

/**
 * Ciclo chiuso: il motore vero dell'app riceve le note e decide che cosa aspettare. Se un passo
 * non viene sentito l'allievo vero lo ripeterebbe: qui si va avanti lo stesso dopo 0,6 s e lo si
 * conta tra i passi «da ripetere», così un solo mancato riconoscimento non rovina tutto il resto.
 */
function runWait(info: Case, audio: Float32Array, sum: Tally, verbose: boolean): void {
  const det = detector(info);
  const steps = info.steps!;
  const engine = new WaitEngine(fakeSteps(steps), { chordWindowMs: 250 });
  const stepTime: number[] = steps.map((_, i) => Math.min(...info.truth.filter((t) => t.step === i && !t.wrong && !t.partial).map((t) => t.t)));
  const wrongTruth = info.truth.filter((t) => t.wrong);
  det.setExpected({ midis: engine.current?.midis ?? [] });
  const notes: string[] = [];
  let forced = 0;
  let wrong = 0;
  let ended = false;
  listen(
    det,
    audio,
    (s) => {
      while (!ended && !engine.finished && s / info.sr >= stepTime[engine.index] + 0.6) {
        forced++;
        if (verbose) notes.push(`passo ${engine.index} (${steps[engine.index].join(',')}) @${stepTime[engine.index].toFixed(2)} da ripetere`);
        if (engine.index + 1 >= steps.length) {
          ended = true;
          det.setExpected(null);
          return;
        }
        engine.seek(engine.index + 1);
        det.setExpected({ midis: engine.current?.midis ?? [] });
      }
    },
    (e) => {
      if (e.type !== 'noteOn' || engine.finished || ended) return;
      const t = e.sample / info.sr;
      for (const ev of engine.noteOn(e.midi, t * 1000)) {
        if (ev.type !== 'wrong') continue;
        // Uno «sbagliato» è giusto se in quel momento è stata davvero suonata una nota sbagliata.
        if (wrongTruth.some((w) => Math.abs(w.t - t) < 0.12)) continue;
        wrong++;
        if (verbose) notes.push(`${e.midi}@${t.toFixed(2)} sbagliato al passo ${ev.stepIndex} (${steps[ev.stepIndex].join(',')})`);
      }
      det.setExpected(engine.current ? { midis: engine.current.midis } : null);
    },
  );
  sum.stepsTotal += steps.length;
  sum.stepsDone += steps.length - forced;
  sum.forced += forced;
  sum.engineWrong += wrong;
  if (forced === 0 && wrong === 0) sum.finished++;
  if (verbose) for (const n of notes) sum.failures.push(`${info.name}: ${n}`);
}

function runTimed(info: Case, audio: Float32Array, sum: Tally, verbose: boolean): void {
  const det = detector(info);
  const steps = fakeSteps(info.steps!, info.beats);
  const bpm = info.bpm ?? 80;
  const first = Math.min(...info.truth.map((t) => t.t));
  const engine = new TimedEngine(steps, {
    bpm,
    countInBeats: 0,
    startBeat: 0,
    rangeStart: 0,
    rangeEnd: (info.beats?.[info.beats.length - 1] ?? steps.length) + 2,
    loop: false,
    onTimeToleranceMs: PRACTICE_CONFIG.onTimeToleranceMs,
    matchWindowMs: PRACTICE_CONFIG.matchWindowMs,
    // Come nell'app: le note arrivano in ritardo, e le omissioni si segnano con lo stesso margine.
    inputLagMs: MIC_CONFIG.inputLagMs,
  });
  // Il battito 0 cade sul primo attacco vero.
  engine.start(first * 1000);
  const window = PRACTICE_CONFIG.matchWindowMs + 140;
  listen(
    det,
    audio,
    (s) => {
      const now = (s / info.sr) * 1000;
      engine.tick(now);
      // Le stesse indicazioni che dà la sessione di pratica (vedi PracticeSession.expectedNotes).
      const soon = engine.pendingAround(now, window + MIC_CONFIG.inputLagMs, window);
      det.setExpected(soon.length > 0 ? { midis: [...new Set(soon.flat())], chords: soon } : null);
    },
    (e) => {
      if (e.type === 'noteOn') engine.noteOn(e.midi, (e.sample / info.sr) * 1000);
    },
  );
  engine.tick(1e9);
  const r = engine.result();
  sum.notes += r.expected;
  sum.hit += r.hit;
  sum.miss += r.missed;
  sum.extra += r.extra;
  sum.stepsTotal += r.hit;
  sum.stepsDone += r.onTime;
  if (verbose && (r.missed > 0 || r.extra > 0)) sum.failures.push(`${info.name}: ${r.missed} mancate, ${r.extra} in più, ${r.onTime}/${r.hit} a tempo`);
}

function pct(a: number, b: number): string {
  return b === 0 ? '   —  ' : `${((100 * a) / b).toFixed(1).padStart(5)}%`;
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

function collect(dir: string, names: string[], verbose: boolean): Map<string, Tally> {
  const groups = new Map<string, Tally>();
  for (const name of names) {
    const { info, audio } = load(dir, name);
    const kinds: string[] = info.mode === 'wait' ? ['guided', 'wait'] : [info.mode];
    for (const kind of kinds) {
      const key = `${info.group} · ${kind}`;
      let sum = groups.get(key);
      if (!sum) groups.set(key, (sum = tally()));
      sum.cases++;
      if (kind === 'guided') runGuided(info, audio, sum, verbose);
      else if (kind === 'wait') runWait(info, audio, sum, verbose);
      else if (kind === 'timed') runTimed(info, audio, sum, verbose);
      else runBlind(info, audio, sum, verbose);
    }
  }
  return groups;
}

function merge(into: Map<string, Tally>, from: Record<string, Tally>): void {
  for (const [key, t] of Object.entries(from)) {
    const s = into.get(key);
    if (!s) {
      into.set(key, t);
      continue;
    }
    for (const field of Object.keys(t) as Array<keyof Tally>) {
      const value = t[field];
      if (typeof value === 'number') (s[field] as number) += value;
      else (s[field] as unknown[]).push(...(value as unknown[]));
    }
  }
}

function report(groups: Map<string, Tally>, cases: number, elapsedMs: number, verbose: boolean): void {
  let audioSec = 0;
  console.log('gruppo'.padEnd(34), 'casi  note   sentite  scambiate  mancate  in più  «sbagl.» falsi | sbagliate: segnalate accettate | senza intoppi · passi · da ripetere · sbagli falsi | attacco    detta dopo');
  for (const [key, s] of [...groups.entries()].sort()) {
    audioSec += s.seconds;
    const late = median(s.lateMs);
    const off = median(s.offMs);
    const p90 = s.lateMs.length ? [...s.lateMs].sort((a, b) => a - b)[Math.floor(s.lateMs.length * 0.9)] : NaN;
    console.log(
      key.padEnd(34),
      String(s.cases).padStart(4),
      String(s.notes).padStart(5),
      pct(s.hit, s.notes),
      String(s.swapped).padStart(8),
      String(s.miss).padStart(9),
      String(s.extra).padStart(7),
      String(s.falseWrong).padStart(10),
      '      |',
      `${String(s.wrongFlagged).padStart(6)}/${String(s.wrongTotal).padEnd(4)}`,
      String(s.wrongAccepted).padStart(9),
      '     |',
      s.stepsTotal ? `${String(s.finished).padStart(3)}/${String(s.cases).padEnd(3)} ${pct(s.stepsDone, s.stepsTotal)} rip ${String(s.forced).padEnd(3)} sb ${String(s.engineWrong).padEnd(3)}`.padEnd(48) : s.noiseAccepted ? `di cui attese: ${s.noiseAccepted}`.padEnd(48) : ''.padEnd(48),
      '|',
      Number.isNaN(off) ? '' : `${off.toFixed(0).padStart(4)} ms   ${late.toFixed(0).padStart(4)} ms (90%: ${p90.toFixed(0)})`,
    );
  }
  console.log(`\n${cases} casi, ${audioSec.toFixed(0)} s di audio in ${(elapsedMs / 1000).toFixed(1)} s (${(audioSec / (elapsedMs / 1000)).toFixed(0)}× il tempo reale)`);
  if (verbose) for (const s of groups.values()) for (const f of s.failures.slice(0, 400)) console.log('  ', f);
}

async function run(dir: string, filter: string | undefined, verbose: boolean, jobs: number, shard: string | undefined): Promise<void> {
  let names = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .filter((n) => !filter || filter.split(',').some((part) => n.includes(part)))
    .sort();
  const started = performance.now();
  if (shard) {
    // Un pezzo del lavoro, per conto di un altro processo: il risultato esce come JSON.
    const [index, of] = shard.split('/').map(Number);
    names = names.filter((_, i) => i % of === index);
    process.stdout.write(JSON.stringify(Object.fromEntries(collect(dir, names, verbose))));
    return;
  }
  const groups = new Map<string, Tally>();
  if (jobs <= 1 || names.length < 4) {
    merge(groups, Object.fromEntries(collect(dir, names, verbose)));
  } else {
    const parts = await Promise.all(
      Array.from({ length: jobs }, (_, i) =>
        new Promise<string>((resolve, reject) => {
          const child = spawn(process.execPath, [join('node_modules', 'vite-node', 'vite-node.mjs'), fileURLToPath(import.meta.url), 'run', dir, ...(filter ? [filter] : []), ...(verbose ? ['-v'] : []), `--shard=${i}/${jobs}`]);
          let text = '';
          child.stdout.on('data', (chunk: Buffer) => (text += chunk.toString()));
          child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
          child.on('error', reject);
          child.on('close', (code: number | null) => (code === 0 ? resolve(text) : reject(new Error(`processo ${i} finito con ${code}`))));
        }),
      ),
    );
    for (const text of parts) merge(groups, JSON.parse(text) as Record<string, Tally>);
  }
  report(groups, names.length, performance.now() - started, verbose);
}

const args = process.argv.slice(2);
const flags = args.filter((x) => x.startsWith('-'));
const [command, a, b] = args.filter((x) => !x.startsWith('-'));
const jobs = Number(flags.find((f) => f.startsWith('--jobs='))?.slice(7) ?? 2);
const shard = flags.find((f) => f.startsWith('--shard='))?.slice(8);
if (command === 'export' && a) void exportPieces(a);
else if (command === 'run' && a) void run(a, b, flags.includes('-v'), jobs, shard);
else console.log('uso: mic-eval.ts export FILE.json | run CARTELLA [filtro[,filtro]] [-v] [--jobs=N]');
