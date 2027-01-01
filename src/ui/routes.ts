import type { Route, TrainTab } from './state';

/**
 * Ogni schermata ha il suo indirizzo dopo il «#»: così il tasto Indietro del browser torna alla
 * schermata precedente e ricaricando la pagina si resta dove si era. Niente dati personali
 * nell'indirizzo: solo il nome della schermata e l'identificatore di lezione o brano.
 */
const TABS: TrainTab[] = ['sight', 'ear', 'technique', 'accompany', 'dynamics', 'rhythm', 'lights', 'theory', 'cold', 'recordings'];

const PLAIN: Array<[Route['name'], string]> = [
  ['dashboard', ''],
  ['lessons', 'lezioni'],
  ['library', 'libreria'],
  ['review', 'ripasso'],
  ['progress', 'progressi'],
  ['instrument', 'tastiera'],
  ['settings', 'impostazioni'],
  ['about', 'informazioni'],
  ['account', 'account'],
  ['onboarding', 'nuovo-profilo'],
  ['assessment', 'valutazione'],
];

const enc = encodeURIComponent;

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'lesson':
      return `#/lezioni/${enc(route.id)}`;
    case 'practice':
      return `#/brano/${enc(route.pieceId)}`;
    case 'learn':
      return `#/impara/${enc(route.pieceId)}`;
    case 'train':
      return `#/allenamento${route.tab ? `/${route.tab}${route.pieceId ? `/${enc(route.pieceId)}` : ''}` : ''}`;
    default: {
      const path = PLAIN.find(([name]) => name === route.name)?.[1] ?? '';
      return `#/${path}`;
    }
  }
}

/** null se l'indirizzo non corrisponde a nessuna schermata. */
export function hashToRoute(hash: string): Route | null {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  let decoded: string[];
  try {
    decoded = parts.map(decodeURIComponent);
  } catch {
    return null;
  }
  const [head, a, b] = decoded;
  if (head === undefined) return { name: 'dashboard' };
  if (head === 'lezioni' && a !== undefined && decoded.length === 2) return { name: 'lesson', id: a };
  if (head === 'brano' && a !== undefined && decoded.length === 2) return { name: 'practice', pieceId: a };
  if (head === 'impara' && a !== undefined && decoded.length === 2) return { name: 'learn', pieceId: a };
  if (head === 'allenamento' && decoded.length <= 3) {
    if (a === undefined) return { name: 'train' };
    if (!TABS.includes(a as TrainTab)) return null;
    return b === undefined ? { name: 'train', tab: a as TrainTab } : { name: 'train', tab: a as TrainTab, pieceId: b };
  }
  if (decoded.length !== 1) return null;
  const plain = PLAIN.find(([, path]) => path === head);
  return plain ? ({ name: plain[0] } as Route) : null;
}
