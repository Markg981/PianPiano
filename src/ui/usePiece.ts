import { useMemo } from 'react';
import { transposeScore, withHandAssignment } from '../music/transpose';
import type { PieceProgress } from '../storage/types';
import { useApp } from './state';

/** Il brano come lo suona l'allievo: mani corrette e trasposizione accettata. */
export function usePiece(pieceId: string | undefined) {
  const { library, pieceProgress, instrument } = useApp();
  const piece = library.find((p) => p.id === pieceId) ?? null;
  const progress = pieceProgress.find((p) => p.pieceId === pieceId) ?? null;
  const semitones = progress?.transpositions[instrument?.id ?? 'default'] ?? 0;
  const hands = JSON.stringify(progress?.handOverrides ?? null);
  const score = useMemo(() => {
    if (!piece) return null;
    const map = JSON.parse(hands) as PieceProgress['handOverrides'];
    return transposeScore(map ? withHandAssignment(piece.score, map) : piece.score, semitones);
  }, [piece, hands, semitones]);
  return { piece, progress, score };
}

export function emptyProgress(profileId: string, pieceId: string): PieceProgress {
  return {
    profileId, pieceId, attempts: 0, completedWait: false, completedTimed: false, bestCorrectRatio: null, lastBpm: null,
    lastHands: null, lastMode: null, lastView: null, transpositions: {}, handOverrides: null, lastPlayedAt: Date.now(),
  };
}
