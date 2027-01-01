import type { Hand, PracticeStep, Score } from '../music/model';
import type { MeasureLoop } from '../music/timeline';
import type { LibraryPiece } from '../content/packs';
import type { PieceProgress } from '../storage/types';
import { roundBpm } from '../engine/passages';
import { tr } from '../i18n';
import { splitPhrases } from './learn';
import type { LightKey, LightRound } from './lights';
import { rng } from './random';

/**
 * Tre abitudini di studio descritte, tra gli altri, da Chuan C. Chang in «Fundamentals of Piano
 * Practice»: qui sono riscritte per l'app. Vengono dall'esperienza di chi insegna, non da misure.
 *
 *  - «Accordo e poi note»: le note vicine si premono prima tutte insieme, così la mano trova la
 *    posizione, poi una alla volta;
 *  - «A freddo»: si riparte da un punto qualsiasi, senza riscaldarsi, per sapere che cosa è sicuro;
 *  - «Chiusura lenta»: l'ultima esecuzione della giornata è lenta e pulita.
 */

/** Più di così non sta sotto una mano sola senza spostarla (un'ottava). */
const MAX_SPAN = 12;
const MAX_KEYS = 5;
const MIN_KEYS = 3;

/** Gruppi di note di fila, tutte diverse, che stanno sotto una mano. Ogni gruppo riparte dall'ultima nota del precedente. */
export function handGroups(steps: PracticeStep[], hand: Hand): number[][] {
  const out: number[][] = [];
  let group: number[] = [];
  const close = (carry: boolean) => {
    if (group.length >= MIN_KEYS) out.push(group);
    group = carry && group.length ? [group[group.length - 1]] : [];
  };
  for (const s of steps) {
    const mine = s.isRest ? [] : s.midis.filter((m) => (s.hands[m] ?? hand) === hand);
    if (mine.length !== 1) {
      close(false);
      continue;
    }
    const m = mine[0];
    const fits = (g: number[]) => !g.includes(m) && g.length < MAX_KEYS && Math.max(m, ...g) - Math.min(m, ...g) <= MAX_SPAN;
    if (group.length && !fits(group)) close(true);
    if (group.length && !fits(group)) group = [];
    group.push(m);
  }
  close(false);
  // Un disegno che torna uguale si studia una volta sola.
  const seen = new Set<string>();
  return out.filter((g) => !seen.has(g.join()) && seen.add(g.join()));
}

export function blockRounds(groups: number[][], hand: Hand): LightRound[] {
  return groups.flatMap((g) => {
    const keys = g.map((midi): LightKey => ({ midi, hand }));
    return [{ keys, together: true, title: tr('insieme, per trovare la posizione') }, { keys, title: tr('una dopo l’altra') }];
  });
}

/** Un brano già portato in fondo e una sua frase, mai la prima: chi sa partire solo dall'inizio non lo sa ancora. */
export function coldStart(progress: PieceProgress[], library: LibraryPiece[], seed: number, avoid?: string): { piece: LibraryPiece; range: MeasureLoop } | null {
  const known = library.flatMap((piece) => {
    const p = progress.find((x) => x.pieceId === piece.id);
    if (!p?.completedTimed && !p?.completedWait) return [];
    const phrases = splitPhrases(piece.score).slice(1);
    return phrases.length ? phrases.map((range) => ({ piece, range })) : [];
  });
  const key = (x: { piece: LibraryPiece; range: MeasureLoop }) => `${x.piece.id}:${x.range.start}`;
  const fresh = known.filter((x) => key(x) !== avoid);
  const list = fresh.length ? fresh : known;
  return list.length ? list[Math.floor(rng(seed)() * list.length)] : null;
}
export const coldKey = (x: { piece: LibraryPiece; range: MeasureLoop }): string => `${x.piece.id}:${x.range.start}`;

/** Velocità della chiusura: metà di quella del brano. */
export const slowBpm = (score: Pick<Score, 'tempoBpm'>): number => roundBpm(score.tempoBpm / 2);
