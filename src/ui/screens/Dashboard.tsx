import { useMemo } from 'react';
import { suggestNext } from '../../adaptive/rules';
import { LESSONS, nextLesson, UNITS } from '../../content/lessons';
import { instrumentKeyCount } from '../../instruments/profile';
import { midiLabel } from '../../music/pitch';
import { formatDate, plural, tone } from '../labels';
import { useApp } from '../state';

/** Punto di partenza: la prossima lezione, con il motivo per cui viene proposta. */
export function Dashboard() {
  const { profile, lessonProgress, pieceProgress, attempts, library, midi, instrument, range, navigate } = useApp();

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
      lessonReason = 'L’hai già iniziata: riprendi da dove eri rimasto.';
    } else if (completedIds.length > 0) {
      lessonReason = `Hai completato ${plural(completedIds.length, 'lezione', 'lezioni')}: questa è la prima ancora da fare a partire dall’unità ${profile.startUnit + 1}.`;
    } else if (profile.assessment) {
      lessonReason = profile.assessment.reason;
    } else {
      lessonReason = `È la prima lezione dell’unità ${profile.startUnit + 1}, il tuo punto di partenza.`;
    }
  }

  const suggestedPiece = lesson?.suggestedPieceId ? library.find((p) => p.id === lesson.suggestedPieceId) : undefined;
  const lastProgress = lastPiece ? pieceProgress.find((p) => p.pieceId === lastPiece.id) : undefined;

  return (
    <div className="stack">
      <h1>{t.greeting(profile.name)}</h1>

      <section className="card accent" aria-labelledby="next-lesson">
        <p className="small muted">{t.nextLesson}</p>
        {lesson ? (
          <>
            <h2 id="next-lesson">{lesson.title}</h2>
            <p className="small muted">
              Unità {lesson.unit}
              {unit ? ` · ${unit.title}` : ''} · circa {lesson.minutes} minuti
            </p>
            <p>{lesson.goal}</p>
            <p className="small">
              <b>Perché questa lezione:</b> {lessonReason}
            </p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => navigate({ name: 'lesson', id: lesson.id })}>
                {lessonState?.status === 'started' ? 'Continua la lezione' : 'Inizia la lezione'}
              </button>
              <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
                Tutte le lezioni
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="next-lesson">Hai completato tutte le lezioni del percorso base</h2>
            <p>Puoi ripassare una lezione, oppure scegliere un brano dalla libreria e portarlo «A tempo».</p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => navigate({ name: 'library' })}>
                Vai alla libreria
              </button>
              <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
                Ripassa una lezione
              </button>
            </div>
          </>
        )}
      </section>

      <div className="grid two">
        <section className="card" aria-labelledby="dash-piece">
          {lastPiece && lastPieceAttempt ? (
            <>
              <h2 id="dash-piece">Riprendi «{lastPiece.title}»</h2>
              <p className="small muted">
                Ultima volta: {formatDate(lastPieceAttempt.at)}
                {lastProgress ? ` · ${plural(lastProgress.attempts, 'tentativo', 'tentativi')}` : ''}
              </p>
              {suggestion ? (
                <>
                  <p>
                    <b>{suggestion.title}</b>
                  </p>
                  <p className="small">
                    <b>Perché te lo proponiamo:</b> {suggestion.reason}
                  </p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id, preset: suggestion.action })}
                    >
                      Esercitati così
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id })}
                    >
                      Apri com’era
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate({ name: 'practice', pieceId: lastPiece.id })}
                >
                  Riprendi il brano
                </button>
              )}
            </>
          ) : (
            <>
              <h2 id="dash-piece">Suona un brano</h2>
              {suggestedPiece ? (
                <>
                  <p>
                    Dopo la lezione puoi provare «{suggestedPiece.title}»: usa le stesse note, in modalità «Aspetta che
                    suoni».
                  </p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => navigate({ name: 'practice', pieceId: suggestedPiece.id })}
                    >
                      Apri «{suggestedPiece.title}»
                    </button>
                    <button type="button" className="btn ghost" onClick={() => navigate({ name: 'library' })}>
                      Libreria
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>Scegli un brano dalla libreria o importa un tuo file MusicXML.</p>
                  <button type="button" className="btn" onClick={() => navigate({ name: 'library' })}>
                    Vai alla libreria
                  </button>
                </>
              )}
            </>
          )}
        </section>

        <section className="card" aria-labelledby="dash-kbd">
          <h2 id="dash-kbd">Tastiera</h2>
          {midi.connected ? (
            <p>
              <span className="chip ok">Collegata</span> {midi.selectedName}
            </p>
          ) : (
            <p>
              <span className="chip warn">Non collegata</span> Puoi esercitarti lo stesso in modalità demo, con la
              tastiera virtuale o i tasti del computer.
            </p>
          )}
          <p className="small muted">
            {instrument
              ? `Strumento attivo: ${instrument.name} · ${instrumentKeyCount(instrument)} tasti, da ${midiLabel(instrument.lowest, profile.naming)} a ${midiLabel(instrument.highest, profile.naming)}.`
              : `Nessuno strumento configurato: uso un’estensione di 61 tasti (MIDI ${range.lowest}–${range.highest}).`}
          </p>
          <button type="button" className="btn" onClick={() => navigate({ name: 'instrument' })}>
            {midi.connected ? 'Impostazioni della tastiera' : 'Collega la tastiera'}
          </button>
        </section>
      </div>

      <section className="card" aria-labelledby="dash-path">
        <h2 id="dash-path">Il tuo percorso</h2>
        <p>
          <progress value={completedIds.length} max={totalLessons} aria-label="Lezioni completate" />{' '}
          {completedIds.length} di {totalLessons} lezioni completate
        </p>
        <p className="small muted">
          Hai indicato circa {profile.minutesPerSession} minuti a sessione
          {lesson ? `: la lezione ne richiede circa ${lesson.minutes}` : ''}. {t.noPenalty}
        </p>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'progress' })}>
          Vedi i progressi
        </button>
      </section>
    </div>
  );
}
