import { useMemo, useState } from 'react';
import { keyName } from '../../music/pitch';
import { accompanimentScore, PATTERNS, PROGRESSIONS, songAccompaniment, type Pattern } from '../../training/harmony';
import { PracticePlayer } from '../components/PracticePlayer';
import { useApp } from '../state';
import { usePiece } from '../usePiece';
import { localeInfo, tr } from '../../i18n';

const KEYS = [0, 1, -1, 2, -2, 3, -3];

/** Giri di accordi o brani della libreria: tu accompagni, l'app suona base e tema. */
export function Accompany({ pieceId }: { pieceId?: string }) {
  const { library, profile, recordAttempt } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [source, setSource] = useState(pieceId ?? '');
  const [pattern, setPattern] = useState<Pattern>('held');
  const [prog, setProg] = useState(PROGRESSIONS[0].id);
  const [fifths, setFifths] = useState(0);
  const { piece, score: song } = usePiece(source || undefined);
  const made = useMemo(() => {
    if (song) return songAccompaniment(song, pattern);
    return { ...accompanimentScore(PROGRESSIONS.find((p) => p.id === prog)!.degrees, fifths, pattern, 80), melody: undefined };
  }, [song, pattern, prog, fifths]);
  const title = piece ? tr('Accompagna «{0}»', piece.title) : tr('Giro di accordi');

  return (
    <>
      <div className="filters">
        <label className="field">
          <span>{tr('Che cosa accompagni')}</span>
          <select className="inline" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{tr('Un giro di accordi')}</option>
            {library.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        {!piece && (
          <>
            <label className="field">
              <span>{tr('Giro')}</span>
              <select className="inline" value={prog} onChange={(e) => setProg(e.target.value)}>
                {PROGRESSIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tr('Tonalità')}</span>
              <select className="inline" value={fifths} onChange={(e) => setFifths(Number(e.target.value))}>
                {KEYS.map((f) => (
                  <option key={f} value={f}>
                    {keyName({ fifths: f, mode: 'major' }, naming)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span>{tr('Ritmo')}</span>
          <select className="inline" value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
            {PATTERNS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="small muted">
        {PATTERNS.find((p) => p.id === pattern)!.text}
        {piece ? tr(' Gli accordi sono ricavati dalle note, uno per battuta: in certi punti possono differire da quelli originali.') : ''}
      </p>
      {made ? (
        <PracticePlayer
          score={made.score}
          title={title}
          chords={made.chords}
          melody={made.melody}
          initial={{ mode: 'timed', backing: true, aid: 1 }}
          onResult={(r) => void recordAttempt('training', `accompany:${source || prog}`, title, r)}
        />
      ) : (
        <div className="banner info">
          <p>{tr('Questo brano cambia metro o usa un metro insolito: l’accompagnamento automatico non lo gestisce. Scegline un altro.')}</p>
        </div>
      )}
    </>
  );
}
