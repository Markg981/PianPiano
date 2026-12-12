import { ADAPTIVE_CONFIG } from '../config';
import { inMeasuresLabel, measureErrorScore, measuresLabel, roundBpm } from '../engine/passages';
import type { AttemptResult, GuideView, PracticeMode } from '../engine/types';
import type { HandSelection } from '../music/model';
import type { MeasureLoop } from '../music/timeline';

/**
 * Regole adattive trasparenti (non un chatbot). Ogni proposta porta con sé il motivo,
 * che l'interfaccia mostra all'allievo. Le soglie stanno in `ADAPTIVE_CONFIG`.
 *
 * Rallentare o chiedere aiuto non è mai un errore: nessuna regola guarda il tempo scelto
 * o la guida usata per giudicare negativamente un tentativo.
 */

type Config = typeof ADAPTIVE_CONFIG;

export type SuggestionKind = 'loop' | 'rhythm' | 'separate-hands' | 'raise-tempo' | 'fewer-aids' | 'together' | 'again';

export interface Suggestion {
  kind: SuggestionKind;
  title: string;
  /** Perché viene proposto: testo mostrato così com'è. */
  reason: string;
  action: {
    loop?: MeasureLoop | null;
    bpm?: number;
    hands?: HandSelection;
    mode?: PracticeMode;
    view?: GuideView;
  };
}

export interface AdaptiveContext {
  /** Il brano ha parti distinte per le due mani. */
  twoHands: boolean;
  /** Tempo indicato dal brano. */
  targetBpm: number;
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isStable(a: AttemptResult, cfg: Config = ADAPTIVE_CONFIG): boolean {
  if (!a.completed || a.expectedNotes === 0) return false;
  if (a.mode === 'timed') {
    const hitRatio = a.correctNotes / a.expectedNotes;
    const onTimeRatio = a.correctNotes > 0 ? a.onTime / a.correctNotes : 0;
    return (
      hitRatio >= cfg.stableHitRatio &&
      onTimeRatio >= cfg.stableOnTimeRatio &&
      a.wrongNotes / a.expectedNotes <= cfg.stableWrongPerNote
    );
  }
  return a.wrongNotes / Math.max(1, a.correctNotes) <= cfg.stableWrongPerNote;
}

/**
 * @param attempts tentativi sullo stesso brano, dal più recente al più vecchio.
 */
export function suggestNext(attempts: AttemptResult[], ctx: AdaptiveContext, cfg: Config = ADAPTIVE_CONFIG): Suggestion[] {
  const last = attempts[0];
  if (!last) return [];
  const out: Suggestion[] = [];

  // 1. Errori concentrati nelle stesse battute → loop breve.
  const scored = last.perMeasure
    .map((s) => ({ s, score: measureErrorScore(s, cfg) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => a.s.measureIndex - b.s.measureIndex);
  const total = scored.reduce((sum, x) => sum + x.score, 0);
  if (total >= cfg.hotspotMinErrors && last.perMeasure.length > cfg.hotspotMaxMeasures) {
    let best: { from: number; to: number; score: number } | null = null;
    for (let i = 0; i < scored.length; i++) {
      let sum = 0;
      for (let j = i; j < scored.length; j++) {
        if (scored[j].s.measureIndex - scored[i].s.measureIndex >= cfg.hotspotMaxMeasures) break;
        sum += scored[j].score;
        if (!best || sum > best.score) best = { from: i, to: j, score: sum };
      }
    }
    if (best && best.score / total >= cfg.hotspotShare) {
      const a = scored[best.from].s;
      const b = scored[best.to].s;
      const bpm = roundBpm(last.bpm * cfg.slowDownFactor);
      out.push({
        kind: 'loop',
        title: `Ripeti ${measuresLabel(a.measureNumber, b.measureNumber)} a ${bpm} BPM`,
        reason: `Il ${pct(best.score / total)} degli errori è concentrato ${inMeasuresLabel(a.measureNumber, b.measureNumber)}: ripetere da solo questo passaggio è più efficace che rifare tutto il brano.`,
        action: { loop: { start: a.measureIndex, end: b.measureIndex }, bpm, mode: last.mode },
      });
    }
  }

  // 2. Note giuste ma attacchi irregolari → esercizio ritmico a velocità ridotta.
  if (last.mode === 'timed' && last.expectedNotes > 0 && last.correctNotes > 0) {
    const hitRatio = last.correctNotes / last.expectedNotes;
    const irregular = (last.early + last.late) / last.correctNotes;
    if (hitRatio >= cfg.pitchOkRatio && irregular >= cfg.timingIrregularRatio) {
      const bpm = roundBpm(last.bpm * cfg.slowDownFactor);
      const direction = last.early > last.late ? 'in anticipo' : 'in ritardo';
      out.push({
        kind: 'rhythm',
        title: `Lavora sul ritmo a ${bpm} BPM con il metronomo`,
        reason: `Le note sono giuste (${pct(hitRatio)}), ma ${pct(irregular)} degli attacchi è fuori tempo, soprattutto ${direction}. Rallentare aiuta a sentire il battito.`,
        action: { bpm, mode: 'timed', loop: last.loop },
      });
    }
  }

  // 3. Difficoltà a mani unite → mani separate (solo se le parti sono identificate).
  if (last.hands === 'both' && ctx.twoHands && last.expectedNotes > 0) {
    const hitRatio = last.correctNotes / last.expectedNotes;
    const wrongPerNote = last.wrongNotes / last.expectedNotes;
    const struggling =
      last.mode === 'timed' ? hitRatio < cfg.handsStruggleHitRatio : wrongPerNote > cfg.handsStruggleWrongPerNote;
    if (struggling) {
      out.push({
        kind: 'separate-hands',
        title: 'Prova a mani separate, prima la destra',
        reason:
          last.mode === 'timed'
            ? `A mani unite hai suonato ${pct(hitRatio)} delle note attese: studiare una mano per volta rende più facile rimetterle insieme.`
            : `A mani unite ci sono stati ${last.wrongNotes} tasti sbagliati su ${last.expectedNotes} note: studiare una mano per volta rende più facile rimetterle insieme.`,
        action: { hands: 'R', mode: last.mode, loop: last.loop },
      });
    }
  }

  // 4. Esecuzione stabile → meno aiuti o tempo più alto.
  const recent = attempts.slice(0, cfg.stableAttempts);
  const comparable = recent.every((a) => a.hands === last.hands && a.mode === last.mode);
  if (out.length === 0 && recent.length >= cfg.stableAttempts && comparable && recent.every((a) => isStable(a, cfg))) {
    if (last.hands !== 'both' && ctx.twoHands) {
      out.push({
        kind: 'together',
        title: 'Unisci le due mani',
        reason: `Gli ultimi ${cfg.stableAttempts} tentativi a mani separate sono stati stabili: è il momento di provare insieme, anche più lentamente.`,
        action: { hands: 'both', bpm: roundBpm(last.bpm * cfg.slowDownFactor), mode: last.mode },
      });
    } else if (last.mode === 'wait') {
      out.push({
        kind: 'raise-tempo',
        title: 'Prova "A tempo" con il metronomo',
        reason: `Negli ultimi ${cfg.stableAttempts} tentativi le note erano quasi tutte giuste: ora puoi allenare anche il ritmo.`,
        action: { mode: 'timed', bpm: roundBpm(Math.min(ctx.targetBpm, last.bpm) * cfg.slowDownFactor) },
      });
    } else if (last.bpm < ctx.targetBpm) {
      const bpm = Math.min(ctx.targetBpm, Math.max(last.bpm + 4, roundBpm(last.bpm * cfg.speedUpFactor)));
      out.push({
        kind: 'raise-tempo',
        title: `Alza il tempo a ${bpm} BPM`,
        reason: `Gli ultimi ${cfg.stableAttempts} tentativi a ${last.bpm} BPM sono stati stabili (note giuste e attacchi puntuali).`,
        action: { bpm, mode: 'timed' },
      });
    } else if (last.view !== 'score') {
      out.push({
        kind: 'fewer-aids',
        title: 'Prova con il solo spartito',
        reason: `Sei stabile al tempo del brano: togliere la guida dei tasti allena la lettura.`,
        action: { view: 'score', mode: last.mode },
      });
    }
  }

  // 5. Se non c'è altro da dire ma ci sono passaggi deboli, proponi il primo.
  if (out.length === 0 && last.passages.length > 0) {
    const p = last.passages[0];
    out.push({
      kind: 'again',
      title: p.text,
      reason:
        p.kind === 'rhythm'
          ? `${capitalize(inMeasuresLabel(p.fromNumber, p.toNumber))} alcuni attacchi erano fuori tempo.`
          : `${capitalize(inMeasuresLabel(p.fromNumber, p.toNumber))} ci sono state note sbagliate o mancanti.`,
      action: { loop: { start: p.startMeasure, end: p.endMeasure }, bpm: p.suggestedBpm, mode: last.mode },
    });
  }

  return out;
}
