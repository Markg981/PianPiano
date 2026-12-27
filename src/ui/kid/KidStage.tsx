import { findLesson } from '../../content/lessons';
import { starsFromMisses, starsFromResult, type CourseState, type Journey, type Stage, type Stars } from '../../course/journey';
import type { AttemptResult } from '../../engine/types';
import { PracticePlayer } from '../components/PracticePlayer';
import { useApp } from '../state';
import { emptyProgress } from '../usePiece';
import { EchoActivity, FindActivity, FingersActivity, FreeActivity, NamesActivity, ReadActivity, RhythmActivity, SongActivity, tuneOfNotes, tuneOfPiece, UpDownActivity, type Outcome } from './activities';
import { Concert } from './Concert';
import { KidLesson } from './KidLesson';
import { Bubble } from './parts';
import { tr } from '../../i18n';

interface Props {
  stage: Stage;
  journey: Journey;
  state: CourseState;
  lessonsDone: ReadonlySet<string>;
  onDone: (stars: Stars) => void;
  onConcert: () => void;
}

/** Una tappa del viaggio: sceglie il gioco giusto e trasforma l'esito in stelle. */
export function KidStage({ stage, journey, state, lessonsDone, onDone, onConcert }: Props) {
  const { library, profile, pieceProgress, recordAttempt, savePieceProgress } = useApp();
  const a = stage.activity;
  const done = (o: Outcome) => onDone(starsFromMisses(o.misses, o.rounds));
  const missing = (what: string) => <Bubble small text={tr('Non trovo {0} di questa tappa. Chiedi a un grande di aprire la mappa.', what)} mood="think" />;

  switch (a.kind) {
    case 'free':
      return <FreeActivity presses={a.presses} say={stage.say} onDone={done} />;
    case 'find':
      return <FindActivity rounds={a.rounds} onDone={done} />;
    case 'names':
      return <NamesActivity pool={a.pool} rounds={a.rounds} intro={stage.say} labels={a.labels} onDone={done} />;
    case 'echo':
      return <EchoActivity pool={a.pool} length={a.length} wins={a.wins} say={stage.say} onDone={done} />;
    case 'updown':
      return <UpDownActivity gaps={a.gaps} rounds={a.rounds} say={stage.say} onDone={done} />;
    case 'rhythm':
      return <RhythmActivity level={a.level} wins={a.wins} say={stage.say} onDone={done} />;
    case 'fingers':
      return <FingersActivity rounds={a.rounds} onDone={done} />;
    case 'read':
      return <ReadActivity pool={a.pool} rounds={a.rounds} named={a.named} say={stage.say} onDone={done} />;
    case 'tune':
      return <SongActivity tune={tuneOfNotes(stage.title, a.notes)} say={stage.say} onDone={done} />;
    case 'song': {
      const piece = library.find((p) => p.id === a.pieceId);
      return piece ? <SongActivity tune={tuneOfPiece(piece)} say={stage.say} onDone={done} /> : missing(tr('la canzone'));
    }
    case 'lesson': {
      const lesson = findLesson(a.lessonId);
      return lesson ? <KidLesson lesson={lesson} onDone={onDone} /> : missing(tr('la lezione'));
    }
    case 'piece': {
      const piece = library.find((p) => p.id === a.pieceId);
      if (!piece || !profile) return missing(tr('il brano'));
      const onResult = (r: AttemptResult) => {
        void recordAttempt('piece', piece.id, piece.title, r);
        if (!r.completed) return;
        const base = pieceProgress.find((p) => p.pieceId === piece.id) ?? emptyProgress(profile.id, piece.id);
        void savePieceProgress({
          ...base,
          attempts: base.attempts + 1,
          completedWait: base.completedWait || r.mode === 'wait',
          completedTimed: base.completedTimed || r.mode === 'timed',
          lastMode: r.mode,
          lastBpm: r.bpm,
          lastHands: r.hands,
          lastPlayedAt: Date.now(),
        });
        onDone(starsFromResult(r));
      };
      return (
        <div className="kid-game">
          <Bubble small text={tr('{0} Guarda e ascolta, poi premi Avvia.', stage.say)} />
          <div className="kid-panel">
            <PracticePlayer simple score={piece.score} title={piece.title} pieceId={piece.id} initial={{ mode: 'wait', view: 'both', aid: 0 }} onResult={onResult} />
          </div>
        </div>
      );
    }
    case 'concert':
      return <Concert journey={journey} state={state} lessonsDone={lessonsDone} onDone={onConcert} />;
  }
}
