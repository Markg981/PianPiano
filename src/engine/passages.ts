import { ADAPTIVE_CONFIG, PRACTICE_CONFIG } from '../config';
import type { MeasureStats, RetryPassage } from './types';
import { tr } from '../i18n';

type AdaptiveConfig = typeof ADAPTIVE_CONFIG;

/** Peso degli errori di una battuta: gli errori di ritmo pesano meno di quelli di altezza. */
export function measureErrorScore(s: MeasureStats, cfg: AdaptiveConfig = ADAPTIVE_CONFIG): number {
  return s.missed + s.wrong + s.extra + cfg.timingErrorWeight * (s.early + s.late);
}

export function roundBpm(bpm: number): number {
  const step = PRACTICE_CONFIG.bpmStep;
  const rounded = Math.round(bpm / step) * step;
  return Math.max(PRACTICE_CONFIG.minBpm, Math.min(PRACTICE_CONFIG.maxBpm, rounded));
}

export function measuresLabel(from: number, to: number): string {
  return from === to ? tr('la battuta {0}', from) : tr('le battute {0}–{1}', from, to);
}

/** Come `measuresLabel`, ma con la preposizione articolata: «nella battuta 3», «nelle battute 2–3». */
export function inMeasuresLabel(from: number, to: number): string {
  return from === to ? tr('nella battuta {0}', from) : tr('nelle battute {0}–{1}', from, to);
}

/**
 * Sceglie da 1 a 3 passaggi da riprovare: battute vicine con errori vengono unite,
 * i passaggi sono ordinati dal più problematico.
 */
export function pickRetryPassages(
  stats: MeasureStats[],
  bpm: number,
  cfg: AdaptiveConfig = ADAPTIVE_CONFIG,
): RetryPassage[] {
  const flagged = stats.filter((s) => measureErrorScore(s, cfg) > 0).sort((a, b) => a.measureIndex - b.measureIndex);

  const groups: MeasureStats[][] = [];
  for (const s of flagged) {
    const last = groups[groups.length - 1];
    if (
      last &&
      s.measureIndex - last[last.length - 1].measureIndex <= 1 &&
      s.measureIndex - last[0].measureIndex < cfg.maxPassageMeasures
    ) {
      last.push(s);
    } else {
      groups.push([s]);
    }
  }

  const passages = groups
    .map((group): RetryPassage => {
      const score = group.reduce((sum, s) => sum + measureErrorScore(s, cfg), 0);
      const pitch = group.reduce((sum, s) => sum + s.missed + s.wrong + s.extra, 0);
      const rhythm = group.reduce((sum, s) => sum + s.early + s.late, 0);
      const kind: RetryPassage['kind'] = pitch > 0 && rhythm > 0 ? 'mixed' : pitch > 0 ? 'pitch' : 'rhythm';
      const fromNumber = group[0].measureNumber;
      const toNumber = group[group.length - 1].measureNumber;
      const suggestedBpm = score >= 2 ? roundBpm(bpm * cfg.slowDownFactor) : roundBpm(bpm);
      return {
        startMeasure: group[0].measureIndex,
        endMeasure: group[group.length - 1].measureIndex,
        fromNumber,
        toNumber,
        score,
        kind,
        suggestedBpm,
        text: tr('Riprova {0} a {1} BPM', measuresLabel(fromNumber, toNumber), suggestedBpm),
      };
    })
    .filter((p) => p.score >= 1)
    .sort((a, b) => b.score - a.score || a.startMeasure - b.startMeasure);

  return passages.slice(0, cfg.maxRetryPassages);
}
