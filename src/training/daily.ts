import type { LibraryPiece } from '../content/packs';
import type { PieceProgress } from '../storage/types';
import { isDue, type ReviewItem } from './review';
import { tr } from '../i18n';

/** Sessione del giorno: una scaletta breve che si adatta al tempo e a ciò che serve ripassare. */
export type DailyKind = 'warmup' | 'review' | 'new' | 'reading' | 'ear' | 'lights' | 'fun' | 'slow';
export interface DailyItem {
  id: string;
  kind: DailyKind;
  title: string;
  reason: string;
  minutes: number;
  target: { type: 'technique' } | { type: 'review' } | { type: 'lesson'; id: string } | { type: 'learn'; pieceId: string } | { type: 'sight' } | { type: 'ear' } | { type: 'lights' } | { type: 'piece'; pieceId: string; slow?: boolean };
}

export function localDay(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dueReviews(progress: PieceProgress[], library: LibraryPiece[], now: number): Array<{ piece: LibraryPiece; item: ReviewItem }> {
  const pieces = new Map(library.map((p) => [p.id, p]));
  return progress
    .flatMap((p) => (p.reviews ?? []).filter((i) => isDue(i, now)).map((item) => ({ piece: pieces.get(p.pieceId), item })))
    .filter((x): x is { piece: LibraryPiece; item: ReviewItem } => !!x.piece && x.item.end < x.piece.score.measures.length)
    .sort((a, b) => a.item.dueAt - b.item.dueAt);
}

/** Livello di lavoro: poco sopra il brano più difficile già completato. */
export function workingLevel(progress: PieceProgress[], library: LibraryPiece[]): number {
  const done = progress.filter((p) => p.completedWait || p.completedTimed).map((p) => library.find((x) => x.id === p.pieceId)?.level ?? 0);
  return done.length ? Math.max(...done) : 0;
}

export function buildDaily(input: {
  minutes: number;
  now: number;
  library: LibraryPiece[];
  progress: PieceProgress[];
  favorites: string[];
  lesson: { id: string; title: string } | null;
  /** Dice se un brano si suona sulla tastiera dell'allievo; senza, si propongono tutti. */
  playable?: (piece: LibraryPiece) => boolean;
  /** Prossimo esercizio del percorso con le luci, per chi usa la striscia. */
  light?: { title: string } | null;
}): DailyItem[] {
  const { library, progress, now } = input;
  const even = Math.floor(now / 86400000) % 2 === 0;
  const items: DailyItem[] = [];
  const by = (id: string) => progress.find((p) => p.pieceId === id);

  items.push({ id: 'warmup', kind: 'warmup', title: tr('Riscaldamento'), reason: tr('Una scala o un accordo, piano e con calma.'), minutes: 2, target: { type: 'technique' } });

  const due = dueReviews(progress, library, now);
  if (due.length) {
    const n = Math.min(3, due.length);
    items.push({ id: 'review', kind: 'review', title: tr('Ripasso'), reason: tr('{0} da rinfrescare, a partire da «{1}».', n === 1 ? tr('Un passaggio') : tr('{0} passaggi', n), due[0].piece.title), minutes: 1 + n, target: { type: 'review' } });
  }

  const level = workingLevel(progress, library);
  const open = library
    .filter((p) => by(p.id)?.learn && !by(p.id)?.completedTimed)
    .sort((a, b) => (by(b.id)?.lastPlayedAt ?? 0) - (by(a.id)?.lastPlayedAt ?? 0))[0];
  const fresh = library.filter((p) => (input.playable?.(p) ?? true) && p.level <= level + 1 && !by(p.id)?.completedWait && !by(p.id)?.completedTimed).sort((a, b) => b.level - a.level)[0];
  if (open) items.push({ id: 'new', kind: 'new', title: tr('Continua «{0}»', open.title), reason: tr('Riprendi il percorso a pezzi da dove eri rimasto.'), minutes: 5, target: { type: 'learn', pieceId: open.id } });
  else if (input.lesson && (even || !fresh)) items.push({ id: 'new', kind: 'new', title: input.lesson.title, reason: tr('La prossima lezione del percorso.'), minutes: 5, target: { type: 'lesson', id: input.lesson.id } });
  else if (fresh) items.push({ id: 'new', kind: 'new', title: tr('Impara «{0}»', fresh.title), reason: tr('È al tuo livello, o appena sopra.'), minutes: 5, target: { type: 'learn', pieceId: fresh.id } });

  items.push(
    even
      ? { id: 'reading', kind: 'reading', title: tr('Lettura a prima vista'), reason: tr('Poche battute mai viste prima.'), minutes: 2, target: { type: 'sight' } }
      : { id: 'ear', kind: 'ear', title: tr('Orecchio'), reason: tr('Cinque domande veloci.'), minutes: 2, target: { type: 'ear' } },
  );

  if (input.light) items.push({ id: 'lights', kind: 'lights', title: tr('Percorso con le luci'), reason: tr('Il prossimo esercizio: «{0}».', input.light.title), minutes: 3, target: { type: 'lights' } });

  const liked = library.filter((p) => input.favorites.includes(p.id));
  const known = library.filter((p) => by(p.id)?.completedWait || by(p.id)?.completedTimed);
  const fun = [...liked, ...known].filter((p) => p.id !== open?.id && p.id !== fresh?.id).sort((a, b) => (by(a.id)?.lastPlayedAt ?? 0) - (by(b.id)?.lastPlayedAt ?? 0))[0];
  if (fun) items.push({ id: 'fun', kind: 'fun', title: tr('Suona «{0}»', fun.title), reason: tr('Per finire, qualcosa che ti piace e che sai già.'), minutes: 3, target: { type: 'piece', pieceId: fun.id } });

  // L'ultima cosa che le mani fanno oggi è lenta e pulita: il brano in studio, o quello appena suonato per piacere.
  const last = (open && (by(open.id)?.completedWait || by(open.id)?.completedTimed) ? open : undefined) ?? known.filter((p) => p.id !== fun?.id).sort((a, b) => (by(b.id)?.lastPlayedAt ?? 0) - (by(a.id)?.lastPlayedAt ?? 0))[0] ?? (fun && known.includes(fun) ? fun : undefined);
  if (last) items.push({ id: 'slow', kind: 'slow', title: tr('Chiusura lenta: «{0}»', last.title), reason: tr('Una volta sola, a metà velocità e con cura: si finisce con un’esecuzione pulita.'), minutes: 2, target: { type: 'piece', pieceId: last.id, slow: true } });

  // Se il tempo è poco si rinuncia prima alla lettura, poi al riscaldamento: ripasso e studio restano.
  for (const drop of ['reading', 'ear', 'warmup', 'lights', 'slow', 'fun'] as const) {
    if (items.reduce((s, i) => s + i.minutes, 0) <= input.minutes + 1) break;
    const at = items.findIndex((i) => i.kind === drop);
    if (at >= 0) items.splice(at, 1);
  }
  return items;
}
