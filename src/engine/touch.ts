import { EPS, TICKS_PER_BEAT, type HandSelection, type Score, type ScoreNote } from '../music/model';
import { handOfStaff } from '../music/timeline';

/**
 * Il tocco: legato e staccato.
 *
 * Si misura solo quello che lo spartito chiede in modo esplicito: i passaggi sotto un arco
 * (la nota va tenuta finché non scende la successiva) e le note con il puntino (vanno lasciate
 * presto). Serve sapere anche quando un tasto viene lasciato, quindi vale solo con una tastiera
 * collegata via cavo: dal microfono lo stacco non si riconosce in modo affidabile.
 *
 * È una misura a parte: non cambia il conteggio delle note giuste né quello del ritmo.
 */
export const TOUCH_CONFIG = {
  /** Sotto un arco due note sono «unite» se tra lo stacco della prima e l'attacco della seconda passa al massimo questo tempo. */
  legatoGapMs: 70,
  /** Una nota con il puntino è «corta» se resta giù al massimo per questa parte del suo valore… */
  staccatoShare: 0.5,
  /** …e in ogni caso non si chiede meno di così: sotto questa soglia conta la meccanica del tasto, non il tocco. */
  staccatoFloorMs: 220,
  /** Con meno passaggi misurati di così non si dice nulla. */
  minItems: 3,
} as const;

export interface TouchCount {
  ok: number;
  total: number;
}

/** Esito del tocco in un tentativo; manca la voce che lo spartito non chiedeva o che non si è potuta misurare. */
export interface TouchReport {
  /** Passaggi sotto un arco: quanti sono stati suonati uniti. */
  legato?: TouchCount;
  /** Note con il puntino: quante sono state lasciate presto. */
  staccato?: TouchCount;
}

export interface TouchPlan {
  /** Note con il puntino: chiave → valore scritto, in battiti. */
  staccato: Map<string, number>;
  /** Passaggi da unire: da un momento (una o più note) al successivo sotto lo stesso arco. */
  links: Array<{ from: string[]; to: string[] }>;
}

export function touchKey(onset: number, midi: number): string {
  return `${Math.round(onset * TICKS_PER_BEAT)}:${midi}`;
}

/** Che cosa chiede lo spartito, per le mani che si stanno suonando. */
export function touchPlan(score: Score, hands: HandSelection): TouchPlan {
  const staccato = new Map<string, number>();
  const links: TouchPlan['links'] = [];
  const voices = new Map<string, ScoreNote[]>();
  for (const n of score.notes) {
    if (n.rest || n.midi === undefined || n.tieStop) continue;
    if (hands !== 'both' && handOfStaff(score, n.staff) !== hands) continue;
    if (n.staccato) staccato.set(touchKey(n.onset, n.midi), n.soundingDuration);
    const key = `${n.staff}-${n.voice}`;
    const list = voices.get(key);
    if (list) list.push(n);
    else voices.set(key, [n]);
  }
  for (const notes of voices.values()) {
    notes.sort((a, b) => a.onset - b.onset || (a.midi ?? 0) - (b.midi ?? 0));
    // Momenti successivi della stessa voce: un accordo è un solo momento.
    const moments: ScoreNote[][] = [];
    for (const n of notes) {
      const last = moments[moments.length - 1];
      if (last && Math.abs(last[0].onset - n.onset) < EPS) last.push(n);
      else moments.push([n]);
    }
    let under = false;
    for (let i = 0; i < moments.length; i++) {
      const here = moments[i];
      const opens = here.some((n) => n.slurStart);
      const closes = here.some((n) => n.slurStop);
      if (under && i > 0) {
        const before = moments[i - 1];
        const end = Math.max(...before.map((n) => n.onset + n.soundingDuration));
        // Una pausa in mezzo spezza l'arco; una nota ribattuta non si può unire a sé stessa.
        const contiguous = Math.abs(end - here[0].onset) < EPS;
        const from = before.filter((n) => !here.some((o) => o.midi === n.midi));
        const to = here.filter((n) => !before.some((o) => o.midi === n.midi));
        if (contiguous && from.length > 0 && to.length > 0) {
          links.push({ from: from.map((n) => touchKey(n.onset, n.midi!)), to: to.map((n) => touchKey(n.onset, n.midi!)) });
        }
      }
      if (closes) under = false;
      if (opens) under = true;
    }
  }
  return { staccato, links };
}

/** Registra attacchi e stacchi delle note attese e ne ricava l'esito del tocco. */
export class TouchMeter {
  private on = new Map<string, number>();
  private off = new Map<string, number>();
  /** Per ogni tasto, le note attese ancora «giù», dalla più vecchia: uno stacco chiude la più vecchia. */
  private held = new Map<number, string[]>();
  private spoiled = false;

  reset(): void {
    this.on.clear();
    this.off.clear();
    this.held.clear();
    this.spoiled = false;
  }

  /** Una nota è arrivata da una fonte di cui non si conosce lo stacco (microfono, tastiera a schermo): niente misura. */
  spoil(): void {
    this.spoiled = true;
  }

  /** Una nota attesa è stata suonata. */
  hit(onset: number, midi: number, timeMs: number): void {
    const key = touchKey(onset, midi);
    this.on.set(key, timeMs);
    this.off.delete(key);
    const down = (this.held.get(midi) ?? []).filter((k) => k !== key);
    down.push(key);
    this.held.set(midi, down);
  }

  /** Un tasto è stato lasciato. */
  release(midi: number, timeMs: number): void {
    const key = this.held.get(midi)?.shift();
    if (key === undefined) return;
    this.off.set(key, timeMs);
  }

  report(plan: TouchPlan, bpm: number, nowMs: number): TouchReport | null {
    if (this.spoiled) return null;
    const beatMs = 60000 / bpm;
    const report: TouchReport = {};

    const staccato: TouchCount = { ok: 0, total: 0 };
    for (const [key, beats] of plan.staccato) {
      const on = this.on.get(key);
      if (on === undefined) continue;
      const heldMs = (this.off.get(key) ?? nowMs) - on;
      const limit = Math.max(TOUCH_CONFIG.staccatoFloorMs, beats * beatMs * TOUCH_CONFIG.staccatoShare);
      // Un tasto ancora giù da poco non dice ancora nulla.
      if (!this.off.has(key) && heldMs <= limit) continue;
      staccato.total++;
      if (heldMs <= limit) staccato.ok++;
    }
    if (staccato.total >= TOUCH_CONFIG.minItems) report.staccato = staccato;

    const legato: TouchCount = { ok: 0, total: 0 };
    for (const link of plan.links) {
      const ons = link.to.map((k) => this.on.get(k));
      const starts = link.from.map((k) => this.on.get(k));
      if (ons.some((t) => t === undefined) || starts.some((t) => t === undefined)) continue;
      const arrive = Math.min(...(ons as number[]));
      // Si riparte da capo (un loop, un errore): la nota d'arrivo è stata suonata prima di quella di partenza.
      if (arrive <= Math.max(...(starts as number[]))) continue;
      // Basta che un dito resti giù fino all'attacco successivo; un tasto ancora tenuto vale come unito.
      const leave = Math.max(...link.from.map((k) => this.off.get(k) ?? Infinity));
      legato.total++;
      if (arrive - leave <= TOUCH_CONFIG.legatoGapMs) legato.ok++;
    }
    if (legato.total >= TOUCH_CONFIG.minItems) report.legato = legato;

    return report.legato || report.staccato ? report : null;
  }
}
