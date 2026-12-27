import { EPS, TICKS_PER_BEAT, type Score } from '../music/model';
import { dynamicRegions, rankOf, type DynamicRegion } from '../music/dynamics';

/**
 * La dinamica: piano, forte, crescendo e diminuendo scritti sullo spartito.
 *
 * Non c'è una forza «giusta» in assoluto: ogni tastiera e ogni mano hanno la loro. Si misura
 * quindi solo il confronto: tra un segno e il successivo la forza media deve cambiare nella
 * direzione scritta, e lungo una forcella la fine deve essere più forte (o più piano) dell'inizio.
 * Serve la forza con cui scende il tasto, quindi vale solo con la tastiera collegata via cavo.
 *
 * È una misura a parte: non cambia il conteggio delle note giuste né quello del ritmo.
 */
export const DYNAMICS_CONFIG = {
  /** Differenza minima di forza media (velocity MIDI) per ogni gradino tra due segni (da p a mp è un gradino)… */
  stepPerRank: 6,
  /** …con questo tetto: da pp a ff non si chiede più di così. */
  maxStep: 18,
  /** Lungo una forcella: differenza minima tra l'inizio e la fine. */
  hairpinStep: 8,
  /** Note minime suonate in un tratto (o in una forcella) perché entri nel confronto. */
  minNotes: 3,
} as const;

export interface DynamicsReport {
  /** Cambi di dinamica misurati: quanti sono andati nella direzione scritta. */
  ok: number;
  total: number;
}

export interface DynamicsPlan {
  regions: DynamicRegion[];
  hairpins: Array<{ start: number; end: number; kind: 'cresc' | 'dim' }>;
}

export function dynamicsPlan(score: Score): DynamicsPlan {
  return { regions: dynamicRegions(score), hairpins: score.dynamics?.hairpins ?? [] };
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export class DynamicsMeter {
  /** Battito (in tick) → forze delle note suonate in quel momento. */
  private readonly hits = new Map<number, number[]>();
  private spoiled = false;

  reset(): void {
    this.hits.clear();
    this.spoiled = false;
  }

  /** Una nota arrivata senza forza (microfono, tastiera virtuale) rende la misura inaffidabile. */
  spoil(): void {
    this.spoiled = true;
  }

  hit(onset: number, velocity: number): void {
    const key = Math.round(onset * TICKS_PER_BEAT);
    const list = this.hits.get(key);
    if (list) list.push(velocity);
    else this.hits.set(key, [velocity]);
  }

  private within(start: number, end: number): number[] {
    const a = Math.round((start - EPS) * TICKS_PER_BEAT);
    const b = Math.round((end - EPS) * TICKS_PER_BEAT);
    const out: Array<[number, number]> = [];
    for (const [tick, list] of this.hits) if (tick >= a && tick < b) out.push([tick, mean(list)]);
    return out.sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  }

  report(plan: DynamicsPlan): DynamicsReport | null {
    if (this.spoiled || this.hits.size === 0) return null;
    const all = [...this.hits.values()].flat();
    // Tastiera a tocco fisso: tutte le note arrivano con la stessa forza, non c'è nulla da misurare.
    if (Math.max(...all) - Math.min(...all) <= 2) return null;
    const report: DynamicsReport = { ok: 0, total: 0 };

    const measured = plan.regions
      .map((r) => ({ r, v: this.within(r.start, r.end) }))
      .filter((x) => x.v.length >= DYNAMICS_CONFIG.minNotes);
    for (let i = 1; i < measured.length; i++) {
      const a = measured[i - 1];
      const b = measured[i];
      const ranks = rankOf(b.r.level) - rankOf(a.r.level);
      if (ranks === 0) continue;
      const need = Math.min(DYNAMICS_CONFIG.maxStep, DYNAMICS_CONFIG.stepPerRank * Math.abs(ranks));
      report.total++;
      if ((mean(b.v) - mean(a.v)) * Math.sign(ranks) >= need) report.ok++;
    }
    for (const h of plan.hairpins) {
      const v = this.within(h.start, h.end);
      if (v.length < DYNAMICS_CONFIG.minNotes) continue;
      const third = Math.max(1, Math.floor(v.length / 3));
      const change = mean(v.slice(-third)) - mean(v.slice(0, third));
      report.total++;
      if (change * (h.kind === 'cresc' ? 1 : -1) >= DYNAMICS_CONFIG.hairpinStep) report.ok++;
    }
    return report.total > 0 ? report : null;
  }
}
