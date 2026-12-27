import { LESSONS, UNITS } from '../../content/lessons';
import type { HandSelection } from '../../music/model';
import type { AttemptRecord } from '../../storage/types';
import { MilestonesCard } from '../components/Milestones';
import { formatDate, HANDS_LABELS, MODE_LABELS, plural, VIEW_LABELS } from '../labels';
import { WeekCard } from '../components/WeekCard';
import { useApp } from '../state';
import { tr } from '../../i18n';

const RECENT_LIMIT = 20;

const KIND_LABELS: Record<AttemptRecord['targetKind'], string> = {
  training: tr('Allenamento'),
  piece: tr('Brano'),
  lesson: tr('Lezione'),
  assessment: tr('Valutazione'),
};

/** Come si è chiuso il tentativo, quando non è stato percorso per intero. */
function endingNote(r: AttemptRecord['result']): string {
  if (r.completed) return '';
  if (r.passes > 0 && r.startMeasureNumber !== undefined) {
    return tr(' · dalla battuta {0} alla fine', r.startMeasureNumber);
  }
  return tr(' · interrotto');
}

/**
 * Etichetta delle mani da mostrare. «Due mani» ha senso solo se il brano ha davvero due parti:
 * per un brano a una mano la scelta predefinita non dice nulla e non va mostrata.
 */
function handsLabel(hands: HandSelection, twoHands: boolean): string | null {
  if (hands !== 'both') return HANDS_LABELS[hands];
  return twoHands ? HANDS_LABELS.both : null;
}

function attemptSummary(a: AttemptRecord): string {
  const r = a.result;
  if (r.mode === 'wait') {
    return tr('{0} di {1} note trovate · {2}{3}', r.correctNotes, r.expectedNotes, plural(r.wrongNotes, tr('tasto sbagliato'), tr('tasti sbagliati')), endingNote(r));
  }
  return tr('{0} di {1} note giuste · a tempo {2}, in anticipo {3}, in ritardo {4} · saltate {5} · in più {6}{7}', r.correctNotes, r.expectedNotes, r.onTime, r.early, r.late, r.missed, r.wrongNotes, endingNote(r));
}

export function Progress() {
  const { profile, lessonProgress, pieceProgress, attempts, library, instruments, navigate } = useApp();
  if (!profile) return null;

  const completed = new Set(lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId));
  const started = lessonProgress.filter((p) => p.status === 'started').length;
  const pieces = [...pieceProgress].filter((p) => p.attempts > 0).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
  const recent = attempts.slice(0, RECENT_LIMIT);
  const minutes = Math.round(attempts.reduce((sum, a) => sum + a.result.durationMs, 0) / 60000);
  const instrumentName = (id: string | null) => instruments.find((i) => i.id === id)?.name ?? null;

  return (
    <div className="stack">
      <h1>{tr('Progressi')}</h1>

      <section className="card" aria-labelledby="prog-summary">
        <h2 id="prog-summary">{tr('In breve')}</h2>
        <ul className="stat-list">
          <li>
            <b>{tr('{0} di {1}', completed.size, LESSONS.length)}</b>
            {tr('Lezioni completate')}{started > 0 ? tr(' ({0} iniziate)', started) : ''}
          </li>
          <li>
            <b>{pieces.length}</b>
            {tr('Brani provati')}
          </li>
          <li>
            <b>{attempts.length}</b>
            {tr('Tentativi registrati')}
          </li>
          <li>
            <b>{minutes < 1 ? tr('meno di 1 minuto') : plural(minutes, tr('minuto'), tr('minuti'))}</b>
            {tr('Tempo suonato in questi tentativi')}
          </li>
        </ul>
        <p className="small muted">
          {tr('Rallentare, usare gli aiuti o ripetere un passaggio non abbassa nessun punteggio: qui trovi solo ciò che hai fatto.')}
        </p>
      </section>

      <WeekCard full />

      <MilestonesCard />

      <section className="card" aria-labelledby="prog-lessons">
        <h2 id="prog-lessons">{tr('Lezioni per unità')}</h2>
        <ul className="list">
          {UNITS.map((u) => {
            const inUnit = LESSONS.filter((l) => l.unit === u.unit);
            const done = inUnit.filter((l) => completed.has(l.id)).length;
            return (
              <li key={u.unit} className="spread">
                <span>{tr('Unità {0} · {1}', u.unit, u.title)}</span>
                <span>
                  <progress value={done} max={inUnit.length} aria-label={tr('Unità {0}: lezioni completate', u.unit)} />{' '}
                  {tr('{0} di {1}', done, inUnit.length)}
                </span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
          {tr('Vai alle lezioni')}
        </button>
      </section>

      <section className="card" aria-labelledby="prog-pieces">
        <h2 id="prog-pieces">{tr('Brani')}</h2>
        {pieces.length === 0 ? (
          <p className="muted">{tr('Non hai ancora provato nessun brano.')}</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th scope="col">{tr('Brano')}</th>
                <th scope="col">{tr('Tentativi')}</th>
                <th scope="col">{tr('Completato')}</th>
                <th scope="col">{tr('Ultimo tempo')}</th>
                <th scope="col">{tr('Guida usata')}</th>
                <th scope="col">{tr('Ultima volta')}</th>
              </tr>
            </thead>
            <tbody>
              {pieces.map((p) => {
                const piece = library.find((x) => x.id === p.pieceId);
                const lastHands = p.lastHands ? handsLabel(p.lastHands, piece?.twoHands ?? false) : null;
                const done = [
                  p.completedWait ? tr('«Aspetta che suoni»') : null,
                  p.completedTimed ? tr('«A tempo»') : null,
                ].filter(Boolean);
                return (
                  <tr key={p.pieceId}>
                    <td>
                      {piece ? (
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => navigate({ name: 'practice', pieceId: p.pieceId })}
                        >
                          {piece.title}
                        </button>
                      ) : (
                        <span className="muted">{tr('Brano non più disponibile')}</span>
                      )}
                    </td>
                    <td>{p.attempts}</td>
                    <td>
                      {done.length === 2 ? tr('✓ {0} e {1}', done[0] ?? '', done[1] ?? '') : done.length === 1 ? `✓ ${done[0]}` : tr('Non ancora per intero')}
                      {p.bestCorrectRatio !== null && (
                        <>
                          <br />
                          <span className="small muted">{tr('Migliore esecuzione a tempo: {0}% delle note previste suonate giuste', Math.round(p.bestCorrectRatio * 100))}</span>
                        </>
                      )}
                    </td>
                    <td>
                      {p.lastBpm !== null ? `♩ = ${p.lastBpm}` : '—'}
                      {lastHands ? ` · ${lastHands}` : ''}
                    </td>
                    <td>{p.lastView ? VIEW_LABELS[p.lastView] : '—'}</td>
                    <td>{formatDate(p.lastPlayedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="card" aria-labelledby="prog-recent">
        <h2 id="prog-recent">{tr('Risultati recenti')}</h2>
        {recent.length === 0 ? (
          <p className="muted">{tr('Qui compariranno gli ultimi tentativi, con ciò che è stato misurato.')}</p>
        ) : (
          <ul className="list">
            {recent.map((a) => {
              const name = instrumentName(a.instrumentId);
              // Il titolo salvato è nella lingua di quel giorno: per i brani si mostra quello di adesso.
              const piece = a.targetKind === 'piece' ? library.find((x) => x.id === a.targetId) : undefined;
              const twoHands = piece?.twoHands ?? false;
              const hands = handsLabel(a.result.hands, twoHands);
              return (
                <li key={a.id}>
                  <div className="spread">
                    <b>{piece?.title ?? a.title}</b>
                    <span className="small muted">{formatDate(a.at)}</span>
                  </div>
                  <div className="row small">
                    <span className="chip">{KIND_LABELS[a.targetKind]}</span>
                    <span className="chip">{MODE_LABELS[a.result.mode]}</span>
                    <span className="chip">♩ = {a.result.bpm}</span>
                    {hands && <span className="chip">{hands}</span>}
                    {a.result.loop && <span className="chip">{tr('In loop')}</span>}
                    {a.result.transposedBy !== 0 && <span className="chip">{tr('Trasposto')}</span>}
                    {a.result.demo ? (
                      <span className="chip warn">{tr('Demo (senza tastiera MIDI)')}</span>
                    ) : (
                      name && <span className="chip">{name}</span>
                    )}
                  </div>
                  <p className="small">{attemptSummary(a)}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="prog-limits">
        <h2 id="prog-limits">{tr('Cosa viene misurato e cosa no')}</h2>
        <p>
          <b>{tr('Misurato:')}</b> {tr('quali tasti premi e, in modalità «A tempo», quando li premi rispetto al battito. Con la tastiera collegata con il cavo, anche legato, staccato e dinamica.')}
        </p>
        <p>
          <b>{tr('Non misurato:')}</b> {tr('uso del pedale, diteggiatura e postura. L’app non può sapere con quale dito suoni: i consigli sulle dita sono indicazioni, non una valutazione.')}
        </p>
      </section>
    </div>
  );
}
