import { useState } from 'react';
import type { CourseState, Journey } from '../../course/journey';
import { useApp } from '../state';
import { EchoActivity, NamesActivity, RhythmActivity, SongActivity, tuneOfPiece, type Tune } from './activities';
import { Concert } from './Concert';
import { LightGame } from './LightGame';
import { Bubble } from './parts';
import { tr } from '../../i18n';

export type Game = 'echo' | 'find' | 'rhythm' | 'songs' | 'concert' | 'lights';

const ICONS: Record<Exclude<Game, 'concert' | 'lights'>, React.ReactNode> = {
  echo: <path d="M10 26v-8h8l10-8v24l-10-8zM34 16q5 6 0 12M39 11q9 11 0 22" />,
  find: <path d="M20 8a12 12 0 1 0 .1 0M29 29l11 11M20 14v12M14 20h12" />,
  rhythm: <path d="M8 18q16-9 32 0v14q-16 9-32 0zM8 18q16 9 32 0M14 4l8 10M34 4l-8 10" />,
  songs: <path d="M16 34V10l22-5v24M16 34a5 4 0 1 1-.1-.1M38 29a5 4 0 1 1-.1-.1" />,
};
const MENU: Array<{ id: Exclude<Game, 'concert' | 'lights'>; title: string }> = [
  { id: 'echo', title: tr('Ripeti') },
  { id: 'find', title: tr('Trova') },
  { id: 'rhythm', title: tr('Ritmo') },
  { id: 'songs', title: tr('Canzoni') },
];
const SONGS = [
  'base/hot-cross-buns', 'base/mary-lamb', 'base/au-clair-de-la-lune', 'base/inno-alla-gioia', 'base/ah-vous-dirai-je', 'base/fra-martino',
  'base/jingle-bells', 'base/vecchia-fattoria', 'base/ponte-di-londra', 'base/tanti-auguri',
];

interface Props {
  game: Game | null;
  journey: Journey;
  state: CourseState;
  lessonsDone: ReadonlySet<string>;
  onPick: (game: Game | null) => void;
  /** Un gioco riuscito: vale per «oggi ho suonato», non per le stelle. */
  onPlayed: () => void;
  onConcert: () => void;
}

/** Giochi liberi, fuori dal viaggio: si rifanno quante volte si vuole. */
export function KidGames({ game, journey, state, lessonsDone, onPick, onPlayed, onConcert }: Props) {
  const { library } = useApp();
  const [round, setRound] = useState(0);
  const [tune, setTune] = useState<Tune | null>(null);
  const again = () => {
    onPlayed();
    setRound((n) => n + 1);
  };

  if (game === null) {
    return (
      <div className="kid-game">
        <Bubble small text={tr('A cosa giochiamo?')} />
        {/* Il menu è una tastiera: quattro tasti bianchi, un gioco per tasto. */}
        <div className="kid-menu">
          {MENU.map((g) => (
            <button key={g.id} type="button" onClick={() => onPick(g.id)}>
              <svg viewBox="0 0 48 44" aria-hidden="true">
                {ICONS[g.id]}
              </svg>
              <b>{g.title}</b>
            </button>
          ))}
          <i />
          <i />
          <i />
        </div>
        <button type="button" className="kid-tab kid-wide" onClick={() => onPick('lights')}>
          {tr('Le lucine')}
        </button>
        <button type="button" className="kid-tab kid-wide" onClick={() => onPick('concert')}>
          {tr('Fai un concerto')}
        </button>
      </div>
    );
  }
  if (game === 'echo') return <EchoActivity key={round} pool={[60, 62, 64, 65, 67]} length={[2, 4]} wins={3} say={tr('Io suono, poi tocca a te.')} onDone={again} />;
  if (game === 'find') return <NamesActivity key={round} pool={[0, 2, 4, 5, 7, 9, 11]} rounds={6} intro="" onDone={again} />;
  if (game === 'rhythm') return <RhythmActivity key={round} level={2} wins={3} say={tr('Ascolta il ritmo, poi battilo uguale.')} onDone={again} />;
  if (game === 'concert') return <Concert journey={journey} state={state} lessonsDone={lessonsDone} onDone={onConcert} />;
  if (game === 'lights') return <LightGame onPlayed={onPlayed} />;
  if (tune) {
    return (
      <SongActivity
        key={tune.title + round}
        tune={tune}
        say={`${tune.title}.`}
        onDone={() => {
          onPlayed();
          setTune(null);
        }}
      />
    );
  }
  return (
    <div className="kid-game">
      <Bubble small text={tr('Quale canzone suoniamo?')} />
      <div className="kid-songs">
        {SONGS.flatMap((id) => library.filter((p) => p.id === id)).map((p) => (
          <button key={p.id} type="button" className="btn" onClick={() => setTune(tuneOfPiece(p))}>
            {p.title}
          </button>
        ))}
      </div>
    </div>
  );
}
