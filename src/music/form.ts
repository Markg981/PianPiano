import { snap, type FormMark, type Measure, type Score, type ScoreDynamics, type ScoreNote } from './model';

/**
 * Ritornelli, finali alternativi e Da Capo.
 *
 * Il modello tiene il brano già «svolto», cioè con le battute nell'ordine in cui si suonano: così
 * motori, risultati e passaggi lavorano su una sequenza lineare e non devono sapere nulla dei
 * salti. Per ridisegnare lo spartito com'è scritto restano `Measure.written`, `Measure.pass` e
 * `Score.form`.
 *
 * Convenzioni: un ritornello senza segno di inizio riparte dall'inizio del brano (o dalla fine
 * del ritornello precedente); al Da Capo i ritornelli non si rifanno e dei finali si suona l'ultimo.
 */

const hasJump = (m: FormMark) => m.repeatStart || m.repeatEnd || m.ending || m.fine || m.dacapo;

/** true se i segni cambiano davvero l'ordine di esecuzione. */
export function changesOrder(marks: readonly FormMark[]): boolean {
  return marks.some((m) => m.repeatEnd || m.ending || m.dacapo);
}

/** Numero più alto tra i finali dello stesso gruppo (battute consecutive sotto una parentesi). */
function lastEndingOf(marks: readonly FormMark[], i: number): number {
  let max = 0;
  for (let k = i; k >= 0 && marks[k].ending; k--) max = Math.max(max, ...marks[k].ending!);
  for (let k = i; k < marks.length && marks[k].ending; k++) max = Math.max(max, ...marks[k].ending!);
  return max;
}

/**
 * Ordine di esecuzione: l'elenco delle battute scritte (0-based) così come si suonano.
 * null se i segni non si chiudono (protezione contro i cicli).
 */
export function playOrder(marks: readonly FormMark[]): number[] | null {
  const order: number[] = [];
  let i = 0;
  let start = 0;
  let pass = 1;
  let dc = false;
  let byJump = false;
  let guard = 0;
  while (i < marks.length) {
    if (++guard > 50000) return null;
    const m = marks[i];
    if (m.repeatStart && !byJump) {
      start = i;
      pass = 1;
    }
    byJump = false;
    if (m.ending) {
      const wanted = dc ? lastEndingOf(marks, i) : pass;
      if (!m.ending.includes(wanted)) {
        i++;
        continue;
      }
    } else if (i > 0 && marks[i - 1].ending && !m.repeatStart) {
      // Usciti dai finali: il tratto successivo è un tratto nuovo.
      start = i;
      pass = 1;
    }
    order.push(i);
    if (m.repeatEnd && !dc) {
      const times = m.ending ? lastEndingOf(marks, i) : m.repeatEnd;
      if (pass < times) {
        pass++;
        i = start;
        byJump = true;
        continue;
      }
      if (!marks[i + 1]?.ending) {
        start = i + 1;
        pass = 1;
      }
    }
    if (dc && m.fine) break;
    if (m.dacapo && !dc) {
      dc = true;
      i = 0;
      start = 0;
      pass = 1;
      continue;
    }
    i++;
  }
  return order;
}

const passId = (id: string, pass: number) => (pass > 1 ? `${id}~${pass}` : id);

/** Dal brano scritto (lineare, una battuta dopo l'altra) al brano svolto. */
export function unfoldScore(written: Score, marks: FormMark[]): Score {
  const order = marks.length === written.measures.length && changesOrder(marks) ? playOrder(marks) : null;
  if (!order || order.length === 0) return written;

  const byMeasure = new Map<number, ScoreNote[]>();
  for (const n of written.notes) {
    const list = byMeasure.get(n.measureIndex);
    if (list) list.push(n);
    else byMeasure.set(n.measureIndex, [n]);
  }
  const seen = new Map<number, number>();
  const measures: Measure[] = [];
  const notes: ScoreNote[] = [];
  const dynamics: ScoreDynamics | undefined = written.dynamics ? { marks: [], hairpins: [] } : undefined;
  let at = 0;
  order.forEach((wi, k) => {
    const src = written.measures[wi];
    const pass = (seen.get(wi) ?? 0) + 1;
    seen.set(wi, pass);
    const start = snap(at);
    measures.push({ ...src, index: k, start, written: wi, ...(pass > 1 ? { pass } : {}) });
    for (const n of byMeasure.get(wi) ?? []) {
      notes.push({ ...n, id: passId(n.id, pass), measureIndex: k, onset: snap(start + (n.onset - src.start)) });
    }
    if (dynamics && written.dynamics) {
      const end = src.start + src.length;
      for (const d of written.dynamics.marks) {
        if (d.onset >= src.start - 1e-6 && d.onset < end - 1e-6) dynamics.marks.push({ ...d, onset: snap(start + (d.onset - src.start)) });
      }
      for (const h of written.dynamics.hairpins) {
        if (h.start >= src.start - 1e-6 && h.start < end - 1e-6) {
          const s = snap(start + (h.start - src.start));
          dynamics.hairpins.push({ ...h, start: s, end: snap(s + (h.end - h.start)) });
        }
      }
    }
    at += src.length;
  });
  notes.sort((a, b) => a.onset - b.onset || a.staff - b.staff || (a.midi ?? -1) - (b.midi ?? -1));
  const total = snap(at);
  if (dynamics) for (const h of dynamics.hairpins) h.end = Math.min(h.end, total);
  return { ...written, measures, notes, totalBeats: total, form: { marks }, ...(dynamics ? { dynamics } : {}) };
}

const cache = new WeakMap<Score, Score>();

/**
 * Lo stesso brano com'è scritto: ogni battuta una volta sola, nell'ordine della carta, senza
 * segni di forma. Per i brani senza ritornelli è il brano stesso.
 */
export function writtenScore(score: Score): Score {
  if (!score.form) return score;
  const hit = cache.get(score);
  if (hit) return hit;
  const count = score.form.marks.length;
  const first = new Map<number, Measure>();
  for (const m of score.measures) if (m.written !== undefined && !first.has(m.written)) first.set(m.written, m);
  const measures: Measure[] = [];
  const shift = new Map<number, { to: number; by: number }>();
  let at = 0;
  for (let wi = 0; wi < count; wi++) {
    const src = first.get(wi);
    if (!src) continue; // una battuta mai suonata non si può ricostruire
    const start = snap(at);
    const { written: _w, pass: _p, ...plain } = src;
    void _w;
    void _p;
    shift.set(src.index, { to: measures.length, by: start - src.start });
    measures.push({ ...plain, index: measures.length, start });
    at += src.length;
  }
  const notes: ScoreNote[] = [];
  for (const n of score.notes) {
    const s = shift.get(n.measureIndex);
    if (s) notes.push({ ...n, measureIndex: s.to, onset: snap(n.onset + s.by) });
  }
  notes.sort((a, b) => a.onset - b.onset || a.staff - b.staff || (a.midi ?? -1) - (b.midi ?? -1));
  let dynamics: ScoreDynamics | undefined;
  if (score.dynamics) {
    dynamics = { marks: [], hairpins: [] };
    const where = (beat: number) => score.measures.find((m) => beat >= m.start - 1e-6 && beat < m.start + m.length - 1e-6);
    for (const d of score.dynamics.marks) {
      const m = where(d.onset);
      const s = m && shift.get(m.index);
      if (s) dynamics.marks.push({ ...d, onset: snap(d.onset + s.by) });
    }
    for (const h of score.dynamics.hairpins) {
      const m = where(h.start);
      const s = m && shift.get(m.index);
      if (s) dynamics.hairpins.push({ ...h, start: snap(h.start + s.by), end: Math.min(snap(at), snap(h.end + s.by)) });
    }
  }
  const { form: _f, ...rest } = score;
  void _f;
  const out: Score = { ...rest, measures, notes, totalBeats: snap(at), ...(dynamics ? { dynamics } : {}) };
  cache.set(score, out);
  return out;
}

/** Segni di forma delle sole battute presenti in `writtenScore` (stesso ordine). */
export function writtenMarks(score: Score): FormMark[] {
  if (!score.form) return [];
  const played = new Set(score.measures.map((m) => m.written));
  return score.form.marks.filter((_, wi) => played.has(wi));
}

/** Da un battito del brano svolto al battito corrispondente sullo spartito scritto. */
export function writtenBeat(score: Score, beat: number): number {
  if (!score.form) return beat;
  const w = writtenScore(score);
  let m = score.measures[0];
  for (const x of score.measures) {
    if (x.start <= beat + 1e-6) m = x;
    else break;
  }
  if (!m || m.written === undefined) return beat;
  // Le battute mai suonate non compaiono in `writtenScore`: l'indice scritto va ricontato.
  const played = [...new Set(score.measures.map((x) => x.written!))].sort((a, b) => a - b);
  const target = w.measures[played.indexOf(m.written)];
  if (!target) return beat;
  return target.start + Math.min(Math.max(0, beat - m.start), m.length);
}

/** Etichetta di una battuta: il numero scritto e, se serve, quale passaggio è. */
export function hasForm(marks: readonly FormMark[]): boolean {
  return marks.some(hasJump);
}
