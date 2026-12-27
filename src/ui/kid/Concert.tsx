import { useMemo, useState } from 'react';
import type { CourseState, Journey } from '../../course/journey';
import { isDone } from '../../course/journey';
import { useApp } from '../state';
import { SongActivity, tuneOfNotes, tuneOfPiece, type Tune } from './activities';
import { Nomo } from './Nomo';
import { Bubble } from './parts';
import { localeTag, tr } from '../../i18n';

interface Props {
  journey: Journey;
  state: CourseState;
  lessonsDone: ReadonlySet<string>;
  /** Chiamata quando il concerto è finito e il diploma è stato visto. */
  onDone: () => void;
}

/** Il concerto: si sceglie una canzone già imparata, si apre il sipario, arrivano applausi e diploma. */
export function Concert({ journey, state, lessonsDone, onDone }: Props) {
  const { library, profile, synth } = useApp();
  const songs = useMemo(() => {
    const out: Tune[] = [];
    const add = (onlyDone: boolean) => {
      for (const s of journey.stages) {
        if (onlyDone && !isDone(s, state, lessonsDone)) continue;
        const a = s.activity;
        if (a.kind === 'tune') out.push(tuneOfNotes(s.title, a.notes));
        if (a.kind === 'song' || a.kind === 'piece') {
          const piece = library.find((p) => p.id === a.pieceId);
          if (piece && !out.some((t) => t.title === piece.title)) out.push(tuneOfPiece(piece));
        }
      }
    };
    add(true);
    // Chi arriva qui con le tappe sbloccate dai grandi sceglie tra tutte le canzoni.
    if (out.length === 0) add(false);
    return out;
  }, [journey, state, lessonsDone, library]);
  const [tune, setTune] = useState<Tune | null>(null);
  const [phase, setPhase] = useState<'pick' | 'curtain' | 'play' | 'diploma'>('pick');
  const name = profile?.name ?? '';

  if (phase === 'pick' || !tune) {
    return (
      <div className="kid-game">
        <Bubble small text={tr('Quale canzone suoni al tuo pubblico?')} />
        <div className="kid-songs">
          {songs.map((s) => (
            <button
              key={s.title}
              type="button"
              className="btn"
              onClick={() => {
                setTune(s);
                setPhase('curtain');
              }}
            >
              {s.title}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (phase === 'curtain') {
    return (
      <div className="kid-game kid-curtain">
        <Bubble small text={tr('Signore e signori, ecco {0}! Suonerà: {1}.', name, tune.title)} mood="happy" />
        <div className="kid-drapes" aria-hidden="true">
          <i />
          <i />
        </div>
        <button type="button" className="kid-go" onClick={() => setPhase('play')}>
          {tr('Apri il sipario')}
        </button>
      </div>
    );
  }
  if (phase === 'play') {
    return (
      <SongActivity
        stage
        tune={tune}
        say={`${tune.title}.`}
        onDone={() => {
          synth.applause(3.5);
          setPhase('diploma');
        }}
      />
    );
  }
  return (
    <div className="kid-game">
      <Bubble small text={tr('Senti che applausi! Questo diploma è tuo.')} mood="happy" />
      <div className="diploma">
        <Nomo mood="happy" size={74} />
        <p className="diploma-kind">{tr('Diploma di concerto')}</p>
        <p className="diploma-name">{name}</p>
        <p>
          {tr('ha suonato «{0}»', tune.title)}<br />
          {tr('davanti al suo pubblico')}
        </p>
        <p className="diploma-date">{new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }).format(Date.now())}</p>
        <p className="diploma-sign">{tr('Firma del pubblico')}</p>
      </div>
      <div className="row kid-print">
        <button type="button" className="kid-tab" onClick={() => window.print()}>
          {tr('Stampa il diploma')}
        </button>
        <button type="button" className="kid-go" onClick={onDone}>
          {tr('Fatto')}
        </button>
      </div>
    </div>
  );
}
