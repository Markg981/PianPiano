import { useEffect } from 'react';
import type { MicHints } from '../mic/detector';
import { useApp } from './state';

/** Oltre questo numero di tasti possibili l'indicazione non aiuta più: meglio ascoltare senza. */
const MAX_ALTERNATIVES = 12;

/** Una sola tra queste note è attesa (per esempio «un Do qualsiasi»): nessuna va suonata insieme alle altre. */
export function oneOf(midis: readonly number[]): MicHints | null {
  if (midis.length === 0 || midis.length > MAX_ALTERNATIVES) return null;
  return { midis, chords: midis.map((m) => [m]) };
}

/**
 * Finché il componente è a schermo dice all'ascolto dal microfono quali note l'app si aspetta
 * (null: nessuna in particolare). Con le note attese il riconoscimento è molto più sicuro.
 * Col cavo o con i tasti a schermo non cambia nulla.
 */
export function useMicHints(hints: MicHints | null): void {
  const { micManager } = useApp();
  const key = hints ? `${hints.any ? 'q' : ''}${(hints.chords ?? [hints.midis]).map((c) => c.join(',')).join('|')}` : null;
  useEffect(() => {
    micManager.setExpected(key === null ? null : hints);
    return () => micManager.setExpected(null);
    // `key` riassume `hints`: l'oggetto cambia a ogni disegno, il suo contenuto no.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [micManager, key]);
}

/**
 * Come `useMicHints`, per i giochi in cui va bene la stessa nota in qualunque ottava:
 * `accepts` dice se un tasto è una risposta giusta (null: nessuna richiesta in corso).
 */
export function useMicAccept(accepts: ((midi: number) => boolean) | null): void {
  const { range } = useApp();
  let hints: MicHints | null = null;
  if (accepts) {
    const midis: number[] = [];
    for (let m = range.lowest; m <= range.highest; m++) if (accepts(m)) midis.push(m);
    hints = oneOf(midis);
  }
  useMicHints(hints);
}
