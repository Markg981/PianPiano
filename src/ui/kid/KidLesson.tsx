import { useEffect, useMemo, useRef, useState } from 'react';
import { previewEvents } from '../../audio/synth';
import { buildScore } from '../../content/dsl';
import type { Exercise, Lesson } from '../../content/lessons';
import { lessonBpm } from '../../course/ages';
import { starsFromResult, type Stars } from '../../course/journey';
import type { TouchReport } from '../../engine/touch';
import type { AttemptResult } from '../../engine/types';
import type { LessonProgress } from '../../storage/types';
import { FindQuiz } from '../components/FindQuiz';
import { soloOf } from '../../instruments/fit';
import { FitPlayer } from '../components/FitPlayer';
import { useApp } from '../state';
import { Bubble } from './parts';
import { speak } from './voice';
import { tr } from '../../i18n';

interface RunProps {
  exercise: Exercise;
  title: string;
  onStars: (stars: Stars) => void;
  onAttempt: (result: AttemptResult) => void;
}

/** Gli stessi esercizi delle lezioni dei grandi, con il lettore semplificato e tempi più comodi. */
function Run({ exercise, title, onStars, onAttempt }: RunProps) {
  const { profile } = useApp();
  const band = profile?.ageBand ?? 'child';
  const score = useMemo(() => (exercise.kind === 'find' ? null : buildScore(exercise.spec)), [exercise]);
  const solo = useMemo(() => (exercise.kind === 'play' ? soloOf(exercise.spec) : undefined), [exercise]);
  // I suggerimenti dei grandi citano i numeri MIDI: a un bambino non servono.
  const kidTargets = useMemo(() => (exercise.kind === 'find' ? exercise.targets.map((t) => ({ ...t, hint: t.hint.replace(/\s*\(MIDI \d+\)/, '') })) : []), [exercise]);
  if (exercise.kind === 'find') {
    return (
      <FindQuiz
        targets={kidTargets}
        onAsk={speak}
        onDone={({ found, asked }) => onStars(found >= asked ? 3 : found >= asked * 0.6 ? 2 : 1)}
      />
    );
  }
  if (!score) return null;
  const done = (r: AttemptResult, partial: boolean) => {
    onAttempt(r);
    if (r.completed && !partial) onStars(starsFromResult(r));
  };
  if (exercise.kind === 'rhythm') {
    return <FitPlayer simple lockMode anyPitch score={score} title={title} initial={{ mode: 'timed', bpm: lessonBpm(exercise.bpm, band) }} onResult={done} />;
  }
  return (
    <FitPlayer
      simple
      lockMode
      score={score}
      solo={solo}
      title={title}
      initial={{ mode: exercise.mode, view: exercise.view ?? 'both', labels: exercise.labels, bpm: lessonBpm(exercise.bpm ?? exercise.spec.tempo, band), aid: 0 }}
      onResult={done}
    />
  );
}

/** Legato e staccato detti a un bambino: quante note si sono tenute per mano, quante hanno rimbalzato. */
function touchLine(touch: TouchReport): string {
  const lines: string[] = [];
  if (touch.legato) lines.push(tr('Le note si sono tenute per mano {0} volte su {1}.', touch.legato.ok, touch.legato.total));
  if (touch.staccato) lines.push(tr('Hanno rimbalzato {0} note su {1}.', touch.staccato.ok, touch.staccato.total));
  return lines.join(' ');
}

/** Una lezione del percorso in tre momenti: scopri, prova, sfida. Le stelle vengono dalla sfida. */
export function KidLesson({ lesson, onDone }: { lesson: Lesson; onDone: (stars: Stars) => void }) {
  const { profile, lessonProgress, synth, recordAttempt, saveLessonProgress } = useApp();
  const [phase, setPhase] = useState<0 | 1 | 2>(0);
  const [tried, setTried] = useState(false);
  const [touch, setTouch] = useState<TouchReport | null>(null);
  const [playing, setPlaying] = useState(false);
  const example = useMemo(() => (lesson.example ? buildScore(lesson.example) : null), [lesson]);
  const current = lessonProgress.find((p) => p.lessonId === lesson.id) ?? null;
  const ref = useRef<LessonProgress | null>(current);
  ref.current = current ?? ref.current;
  useEffect(() => () => synth.stopPreview(), [synth]);

  const save = (patch: Partial<LessonProgress>) => {
    if (!profile) return;
    const base = ref.current;
    const next: LessonProgress = {
      profileId: profile.id,
      lessonId: lesson.id,
      status: base?.status ?? 'started',
      attempts: base?.attempts ?? 0,
      lastView: base?.lastView ?? null,
      lastBpm: base?.lastBpm ?? null,
      completedAt: base?.completedAt ?? null,
      ...patch,
      updatedAt: Date.now(),
    };
    ref.current = next;
    void saveLessonProgress(next);
  };
  const go = (next: 0 | 1 | 2) => {
    synth.stopPreview();
    setPlaying(false);
    setTried(false);
    setTouch(null);
    if (next > 0 && !ref.current) save({});
    setPhase(next);
    window.scrollTo(0, 0);
  };
  const attempt = (which: string) => (r: AttemptResult) => {
    void recordAttempt('lesson', lesson.id, `${lesson.title} · ${which}`, r);
    save({ attempts: (ref.current?.attempts ?? 0) + 1, lastView: r.view, lastBpm: r.bpm });
    setTouch(r.touch ?? null);
  };
  const listen = () => {
    if (!example) return;
    if (playing) {
      synth.stopPreview();
      return setPlaying(false);
    }
    synth.ensure();
    setPlaying(synth.playNotes(previewEvents(example), () => setPlaying(false)));
  };

  const text = lesson.explanationChild ?? lesson.explanation;
  if (phase === 0) {
    return (
      <div className="kid-game">
        <Bubble small text={text.join(' ')}>
          {example && (
            <button type="button" className="kid-again" onClick={listen} aria-pressed={playing}>
              {playing ? tr('Ferma') : tr('Ascolta l’esempio')}
            </button>
          )}
        </Bubble>
        <button type="button" className="kid-go" onClick={() => go(1)}>
          {tr('Proviamo!')}
        </button>
      </div>
    );
  }
  const exercise = phase === 1 ? lesson.exercise : lesson.check;
  return (
    <div className="kid-game">
      <Bubble
        small
        text={touch && tried ? touchLine(touch) : `${phase === 1 ? tr('Proviamo.') : tr('Ora la sfida!')} ${exercise.introChild ?? exercise.intro}`}
        mood={tried ? 'happy' : 'idle'}
      />
      <div className="kid-panel">
        <Run
          key={phase}
          exercise={exercise}
          title={`${lesson.title} · ${phase === 1 ? tr('prova') : tr('sfida')}`}
          onAttempt={attempt(phase === 1 ? tr('esercizio') : tr('mini-verifica'))}
          onStars={(stars) => {
            if (phase === 1) return setTried(true);
            save({ status: 'completed', completedAt: ref.current?.completedAt ?? Date.now() });
            onDone(stars);
          }}
        />
      </div>
      {phase === 1 && (
        <button type="button" className={tried ? 'kid-go' : 'kid-tab'} onClick={() => go(2)}>
          {tried ? tr('Vai alla sfida') : tr('Salta alla sfida')}
        </button>
      )}
    </div>
  );
}
