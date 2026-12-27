import { useEffect, useState } from 'react';
import { previewEvents } from '../../audio/synth';
import type { Difficulty } from '../../music/difficulty';
import { difficultyOf } from '../../music/difficulty';
import { importErrorMessage } from '../../music/import';
import type { Score } from '../../music/model';
import { VERSION_LABELS, VERSIONS } from '../../music/simplify';
import type { Version } from '../../music/simplify';
import { levelLabel } from '../labels';
import { useApp } from '../state';
import { lower, tr } from '../../i18n';

export interface VersionResult {
  version: Version;
  score: Score | null;
  difficulty: Difficulty | null;
  error: string | null;
}

export function buildVersions(make: (version: Version) => Score): VersionResult[] {
  return VERSIONS.map((version) => {
    try {
      const score = make(version);
      return { version, score, difficulty: difficultyOf(score), error: null };
    } catch (err) {
      return { version, score: null, difficulty: null, error: importErrorMessage(err) };
    }
  });
}

/** Le versioni scelte, con il nome della versione nel titolo. */
export function chosenItems(title: string, results: VersionResult[], chosen: Version[]): Array<{ title: string; score: Score }> {
  const name = title.trim() || tr('Brano');
  return results.flatMap((r) =>
    r.score && chosen.includes(r.version) ? [{ title: `${name} (${lower(VERSION_LABELS[r.version])})`, score: r.score }] : [],
  );
}

/** Le tre versioni di un brano: livello, ascolto e scelta di quali aggiungere. */
export function VersionTable({ results, hints, chosen, onChoose }: {
  results: VersionResult[];
  hints: Record<Version, string>;
  chosen: Version[];
  onChoose: (versions: Version[]) => void;
}) {
  const { synth } = useApp();
  const [playing, setPlaying] = useState<Version | null>(null);

  // Se lo spartito cambia, o la tabella si chiude, ciò che suonava non corrisponde più.
  useEffect(
    () => () => {
      synth.stopPreview();
      setPlaying(null);
    },
    [results, synth],
  );

  const listen = (version: Version, score: Score) => {
    synth.stopPreview();
    if (playing === version) return setPlaying(null);
    synth.ensure();
    setPlaying(synth.playNotes(previewEvents(score), () => setPlaying((v) => (v === version ? null : v))) ? version : null);
  };

  return (
    <table className="data">
      <thead>
        <tr>
          <th scope="col">{tr('Aggiungi')}</th>
          <th scope="col">{tr('Difficoltà')}</th>
          <th scope="col">{tr('Ascolta')}</th>
        </tr>
      </thead>
      <tbody>
        {results.map((r) => (
          <tr key={r.version}>
            <td>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={!r.score}
                  checked={!!r.score && chosen.includes(r.version)}
                  onChange={(e) => onChoose(e.target.checked ? [...chosen, r.version] : chosen.filter((v) => v !== r.version))}
                />
                <span>
                  <b>{VERSION_LABELS[r.version]}</b>
                  <br />
                  <span className="small muted">{r.error ?? hints[r.version]}</span>
                </span>
              </label>
            </td>
            <td>
              {r.difficulty && levelLabel(r.difficulty.level)}
              {r.difficulty && r.difficulty.reasons.length > 0 && <div className="small muted">{r.difficulty.reasons.join(', ')}</div>}
            </td>
            <td>
              {r.score && (
                <button
                  type="button"
                  className="btn small"
                  disabled={!synth.available}
                  aria-label={playing === r.version ? tr('Ferma la versione {0}', lower(VERSION_LABELS[r.version])) : tr('Ascolta la versione {0}', lower(VERSION_LABELS[r.version]))}
                  onClick={() => listen(r.version, r.score!)}
                >
                  {playing === r.version ? tr('■ Ferma') : tr('▶ Ascolta')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
