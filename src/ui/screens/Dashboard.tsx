import { useMemo } from 'react';
import { suggestNext } from '../../adaptive/rules';
import { LESSONS, nextLesson, UNITS } from '../../content/lessons';
import { instrumentKeyCount } from '../../instruments/profile';
import { midiLabel } from '../../music/pitch';
import { formatDate, plural, tone } from '../labels';
import { DailyCard } from '../components/DailyCard';
import { LevelBrief } from '../components/Levels';
import { MilestonesBrief } from '../components/Milestones';
import { WeekCard } from '../components/WeekCard';
import { useApp } from '../state';
import { tr } from '../../i18n';

/** Punto di partenza: la prossima lezione, con il motivo per cui viene proposta. */
export function Dashboard() {
  const { profile, lessonProgress, pieceProgress, attempts, library, midi, mic, hears, instrument, range, navigate } = useApp();

  const completedIds = useMemo(
    () => lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId),
    [lessonProgress],
  );

  const lastPieceAttempt = useMemo(() => attempts.find((a) => a.targetKind === 'piece') ?? null, [attempts]);
  const lastPiece = lastPieceAttempt ? (library.find((p) => p.id === lastPieceAttempt.targetId) ?? null) : null;

  const suggestion = useMemo(() => {
    if (!lastPiece) return null;
    const results = attempts
      .filter((a) => a.targetKind === 'piece' && a.targetId === lastPiece.id)
      .map((a) => a.result);
    return suggestNext(results, { twoHands: lastPiece.twoHands, targetBpm: lastPiece.score.tempoBpm })[0] ?? null;
  }, [attempts, lastPiece]);

  if (!profile) return null;

  const t = tone(profile.ageBand);
  const lesson = nextLesson(profile.startUnit, completedIds);
  const lessonState = lesson ? lessonProgress.find((p) => p.lessonId === lesson.id) : undefined;
  const unit = lesson ? UNITS.find((u) => u.unit === lesson.unit) : undefined;
  const totalLessons = LESSONS.length;

  let lessonReason = '';
  if (lesson) {
    if (lessonState?.status === 'started') {
      lessonReason = tr('L’hai già iniziata: riprendi da dove eri rimasto.');
    } else if (completedIds.length > 0) {
      lessonReason = tr('Hai completato {0}: questa è la prima ancora da fare a partire dall’unità {1}.', plural(completedIds.length, tr('lezione'), tr('lezioni')), profile.startUnit + 1);
    } else if (profile.assessment) {
      lessonReason = profile.assessment.reason;
    } else {
      lessonReason = tr('È la prima lezione dell’unità {0}, il tuo punto di partenza.', profile.startUnit + 1);
    }
  }

  const suggestedPiece = lesson?.suggestedPieceId ? library.find((p) => p.id === lesson.suggestedPieceId) : undefined;
  const lastProgress = lastPiece ? pieceProgress.find((p) => p.pieceId === lastPiece.id) : undefined;

  return (
    <div className="stack">
      <h1>{t.greeting(profile.name)}</h1>

      <DailyCard lesson={lesson} />

      <WeekCard />

      <LevelBrief onOpen={() => navigate({ name: 'lessons' })} />

      <section className="card" aria-labelledby="next-lesson">
        <p className="small muted">{t.nextLesson}</p>
        {lesson ? (
          <>
            <h2 id="next-lesson">{lesson.title}</h2>
            <p className="small muted">{tr('Unità {0}{1} · circa {2} minuti', lesson.unit, unit ? ` · ${unit.title}` : '', lesson.minutes)}</p>
            <p>{lesson.goal}</p>
            <p className="small">
              <b>{tr('Perché questa lezione:')}</b> {lessonReason}
            </p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => navigate({ name: 'lesson', id: lesson.id })}>
                {lessonState?.status === 'started' ? tr('Continua la lezione') : tr('Inizia la lezione')}
              </button>
              <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
                {tr('Tutte le lezioni')}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="next-lesson">{tr('Hai completato tutte le lezioni del corso')}</h2>
            <p>{tr('Puoi ripassare una lezione, oppure scegliere un brano dalla libreria e portarlo «A tempo».')}</p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => navigate({ name: 'library' })}>
                {tr('Vai alla libreria')}
              </button>
              <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
                {tr('Ripassa una lezione')}
              </button>
            </div>
          </>
        )}
      </section>

      <div className="grid two">
        <section className="card" aria-labelledby="dash-piece">
          {lastPiece && lastPieceAttempt ? (
            <>
              <h2 id="dash-piece">{tr('Riprendi «{0}»', lastPiece.title)}</h2>
              <p className="small muted">{tr('Ultima volta: {0}{1}', formatDate(lastPieceAttempt.at), lastProgress ? ` · ${plural(lastProgress.attempts, tr('tentativo'), tr('tentativi'))}` : '')}</p>
              {suggestion ? (
                <>
                  <p>
                    <b>{suggestion.title}</b>
                  </p>
                  <p className="small">
                    <b>{tr('Perché te lo proponiamo:')}</b> {suggestion.reason}
                  </p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id, preset: suggestion.action })}
                    >
                      {tr('Esercitati così')}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id })}
                    >
                      {tr('Apri com’era')}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id })}
                >
                  {tr('Riprendi il brano')}
                </button>
              )}
            </>
          ) : (
            <>
              <h2 id="dash-piece">{tr('Suona un brano')}</h2>
              {suggestedPiece ? (
                <>
                  <p>{tr('Dopo la lezione puoi provare «{0}»: usa le stesse note, in modalità «Aspetta che suoni».', suggestedPiece.title)}</p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => navigate({ name: 'practice', pieceId: suggestedPiece.id })}
                    >{tr('Apri «{0}»', suggestedPiece.title)}</button>
                    <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
                      {tr('Libreria')}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>{tr('Scegli un brano dalla libreria o importa un tuo file MusicXML.')}</p>
                  <button type="button" className="btn" onClick={() => navigate({ name: 'library' })}>
                    {tr('Vai alla libreria')}
                  </button>
                </>
              )}
            </>
          )}
        </section>

        <section className="card" aria-labelledby="dash-kbd">
          <h2 id="dash-kbd">{tr('Tastiera')}</h2>
          {midi.connected ? (
            <p>
              <span className="chip ok">{tr('Collegata')}</span> {midi.selectedName}
            </p>
          ) : mic.listening ? (
            <p>
              <span className="chip ok">{tr('Microfono in ascolto')}</span> {tr('L’app sente le note che suoni sul tuo strumento.')}
            </p>
          ) : (
            <p>
              <span className="chip warn">{tr('Non collegata')}</span> {tr('Puoi esercitarti lo stesso in modalità demo, con la tastiera virtuale o i tasti del computer.')}
            </p>
          )}
          <p className="small muted">
            {instrument
              ? tr('Strumento attivo: {0} · {1} tasti, da {2} a {3}.', instrument.name, instrumentKeyCount(instrument), midiLabel(instrument.lowest, profile.naming), midiLabel(instrument.highest, profile.naming))
              : tr('Nessuno strumento configurato: uso un’estensione di 61 tasti (MIDI {0}–{1}).', range.lowest, range.highest)}
          </p>
          <button type="button" className="btn" onClick={() => navigate({ name: 'instrument' })}>
            {hears ? tr('Impostazioni della tastiera') : tr('Collega la tastiera')}
          </button>
        </section>
      </div>

      <MilestonesBrief onOpen={() => navigate({ name: 'progress' })} />

      <section className="card" aria-labelledby="dash-path">
        <h2 id="dash-path">{tr('Il tuo percorso')}</h2>
        <p>
          <progress value={completedIds.length} max={totalLessons} aria-label={tr('Lezioni completate')} />{' '}
          {tr('{0} di {1} lezioni completate', completedIds.length, totalLessons)}
        </p>
        <p className="small muted">{tr('Hai indicato circa {0} minuti a sessione{1}. {2}', profile.minutesPerSession, lesson ? tr(': la lezione ne richiede circa {0}', lesson.minutes) : '', t.noPenalty)}</p>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'progress' })}>
          {tr('Vedi i progressi')}
        </button>
      </section>
    </div>
  );
}
