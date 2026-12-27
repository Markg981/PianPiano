/**
 * Collegamento tra il modello normalizzato e il cursore del motore di notazione.
 *
 * Il cursore di OpenSheetMusicDisplay avanza per "fermate": ogni istante in cui inizia
 * almeno una nota o una pausa (comprese le note che proseguono una legatura). Gli eventi
 * di pratica cadono sempre su una di queste fermate: basta quindi trovare la fermata
 * che corrisponde al battito dell'evento corrente.
 */

/** Indice dell'ultima fermata che non supera `beat` (0 se `beat` precede tutte). */
export function cursorIndexForBeat(stops: number[], beat: number, eps = 1e-3): number {
  let lo = 0;
  let hi = stops.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (stops[mid] <= beat + eps) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Quanti passi fare, e se serve ripartire dall'inizio, per portare il cursore a `target`. */
export function cursorMoves(current: number, target: number): { reset: boolean; steps: number } {
  if (target >= current) return { reset: false, steps: target - current };
  return { reset: true, steps: target };
}

/** Verifica che ogni battito atteso coincida con una fermata del cursore. */
export function unmatchedBeats(stops: number[], beats: number[], eps = 1e-3): number[] {
  return beats.filter((b) => {
    const i = cursorIndexForBeat(stops, b, eps);
    return stops.length === 0 || Math.abs(stops[i] - b) > eps;
  });
}

/**
 * Con i ritornelli il cursore del motore di notazione ripassa sugli stessi punti dello spartito.
 * Qui ogni punto scritto compare una volta sola, con il passo a cui il cursore lo incontra per
 * la prima volta: per mostrare la seconda volta di una battuta basta tornare a quel passo.
 */
export function firstVisits(times: number[], eps = 1e-3): { stops: number[]; steps: number[] } {
  const order = times.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  const stops: number[] = [];
  const steps: number[] = [];
  for (const { t, i } of order) {
    if (stops.length > 0 && Math.abs(stops[stops.length - 1] - t) <= eps) continue;
    stops.push(t);
    steps.push(i);
  }
  return { stops, steps };
}
