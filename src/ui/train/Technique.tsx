import { useMemo, useState } from 'react';
import { roundBpm } from '../../engine/passages';
import type { AttemptResult } from '../../engine/types';
import type { HandSelection } from '../../music/model';
import { keyName } from '../../music/pitch';
import { stagePassed } from '../../training/learn';
import { GOAL_BPM, START_BPM, suggestTechnique, TECHNIQUE_KEYS, TECHNIQUE_LABELS, techniqueId, techniqueScore, type TechniqueKind } from '../../training/technique';
import { PracticePlayer } from '../components/PracticePlayer';
import { HANDS_LABELS } from '../labels';
import { useApp } from '../state';
import { localeInfo, lower, tr } from '../../i18n';

const STEP = 6;

export function Technique() {
  const { profile, updateTraining, recordAttempt, completeDaily } = useApp();
  const best = profile?.training?.technique ?? {};
  const [choice, setChoice] = useState(() => {
    const s = suggestTechnique(best);
    return { kind: s.kind, keyId: s.key.id, hands: s.hands as HandSelection };
  });
  const id = techniqueId(choice.kind, TECHNIQUE_KEYS.find((k) => k.id === choice.keyId)!, choice.hands);
  const top = best[id] ?? 0;
  const [bpm, setBpm] = useState(() => Math.min(GOAL_BPM, top ? roundBpm(top + STEP) : START_BPM));
  const [passed, setPassed] = useState<string | null>(null);
  const key = TECHNIQUE_KEYS.find((k) => k.id === choice.keyId)!;
  const score = useMemo(() => techniqueScore(choice.kind, key, choice.hands, bpm), [choice.kind, key, choice.hands, bpm]);
  const naming = profile?.naming ?? localeInfo().naming;
  const keyText = keyName(key, naming);
  // Frasi intere: «Scala di Do maggiore» in inglese è «C major scale», con le parole in un altro ordine.
  const title = { scale: tr('Scala di {0}', keyText), chords: tr('Accordo e rivolti di {0}', keyText), arpeggio: tr('Arpeggio di {0}', keyText) }[choice.kind];

  const change = (patch: Partial<typeof choice>) => {
    const c = { ...choice, ...patch };
    const reached = best[techniqueId(c.kind, TECHNIQUE_KEYS.find((k) => k.id === c.keyId)!, c.hands)] ?? 0;
    setChoice(c);
    setBpm(Math.min(GOAL_BPM, reached ? roundBpm(reached + STEP) : START_BPM));
    setPassed(null);
  };
  const onResult = (r: AttemptResult) => {
    void recordAttempt('training', `technique:${id}`, `${title}, ${lower(HANDS_LABELS[choice.hands])}`, r);
    completeDaily('warmup');
    // Togliere una mano dal lettore è utile per studiare, ma non è questo esercizio.
    if (!stagePassed(r) || r.loop !== null || r.mode !== 'timed' || r.hands !== 'both') return setPassed(null);
    if (r.bpm > top) void updateTraining({ technique: { ...best, [id]: r.bpm } });
    setPassed(tr('Pulita a {0} BPM.', r.bpm));
  };

  return (
    <>
      <div className="filters">
        <label className="field">
          <span>{tr('Esercizio')}</span>
          <select className="inline" value={choice.kind} onChange={(e) => change({ kind: e.target.value as TechniqueKind })}>
            {(Object.keys(TECHNIQUE_LABELS) as TechniqueKind[]).map((k) => (
              <option key={k} value={k}>
                {TECHNIQUE_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{tr('Tonalità')}</span>
          <select className="inline" value={choice.keyId} onChange={(e) => change({ keyId: e.target.value })}>
            {TECHNIQUE_KEYS.map((k) => (
              <option key={k.id} value={k.id}>
                {keyName(k, naming)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{tr('Mani')}</span>
          <select className="inline" value={choice.hands} onChange={(e) => change({ hands: e.target.value as HandSelection })}>
            {(['R', 'L', 'both'] as const).map((h) => (
              <option key={h} value={h}>
                {HANDS_LABELS[h]}
              </option>
            ))}
          </select>
        </label>
        <p className="small muted">{top ? tr('Il tuo massimo: {0} BPM.', top) : tr('Mai superato finora.')}</p>
      </div>
      {passed && (
        <div className="banner ok" role="status">
          <p>{passed}</p>
          {bpm < GOAL_BPM && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setBpm(Math.min(GOAL_BPM, roundBpm(Math.max(bpm, best[id] ?? 0) + STEP)));
                setPassed(null);
              }}
            >
              {tr('Un poco più veloce')}
            </button>
          )}
        </div>
      )}
      <PracticePlayer key={`${id}:${bpm}`} score={score} title={title} initial={{ mode: 'timed', bpm, aid: 0 }} onResult={onResult} />
      <p className="small muted">{tr('Tieni il polso morbido e fermati se senti fastidio: la velocità arriva da sola, la tensione no.')}</p>
    </>
  );
}
