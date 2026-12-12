import { LESSONS, UNITS } from '../../content/lessons';
import type { HandSelection } from '../../music/model';
import type { AttemptRecord } from '../../storage/types';
import { formatDate, HANDS_LABELS, MODE_LABELS, plural, VIEW_LABELS } from '../labels';
import { useApp } from '../state';

const RECENT_LIMIT = 20;

const KIND_LABELS: Record<AttemptRecord['targetKind'], string> = {
  piece: 'Brano',
  lesson: 'Lezione',
  assessment: 'Valutazione',
};

/** Come si è chiuso il tentativo, quando non è stato percorso per intero. */
function endingNote(r: AttemptRecord['result']): string {
  if (r.completed) return '';
  if (r.passes > 0 && r.startMeasureNumber !== undefined) {
    return ` · dalla battuta ${r.startMeasureNumber} alla fine`;
  }
  return ' · interrotto';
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
    return `${r.correctNotes} di ${r.expectedNotes} note trovate · ${plural(r.wrongNotes, 'tasto sbagliato', 'tasti sbagliati')}${endingNote(r)}`;
  }
  return `${r.correctNotes} di ${r.expectedNotes} note giuste · a tempo ${r.onTime}, in anticipo ${r.early}, in ritardo ${r.late} · saltate ${r.missed} · in più ${r.wrongNotes}${endingNote(r)}`;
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
      <h1>Progressi</h1>

      <section className="card" aria-labelledby="prog-summary">
        <h2 id="prog-summary">In breve</h2>
        <ul className="stat-list">
          <li>
            <b>
              {completed.size} di {LESSONS.length}
            </b>
            Lezioni completate{started > 0 ? ` (${started} iniziate)` : ''}
          </li>
          <li>
            <b>{pieces.length}</b>
            Brani provati
          </li>
          <li>
            <b>{attempts.length}</b>
            Tentativi registrati
          </li>
          <li>
            <b>{minutes < 1 ? 'meno di 1 minuto' : plural(minutes, 'minuto', 'minuti')}</b>
            Tempo suonato in questi tentativi
          </li>
        </ul>
        <p className="small muted">
          Rallentare, usare gli aiuti o ripetere un passaggio non abbassa nessun punteggio: qui trovi solo ciò che hai
          fatto.
        </p>
      </section>

      <section className="card" aria-labelledby="prog-lessons">
        <h2 id="prog-lessons">Lezioni per unità</h2>
        <ul className="list">
          {UNITS.map((u) => {
            const inUnit = LESSONS.filter((l) => l.unit === u.unit);
            const done = inUnit.filter((l) => completed.has(l.id)).length;
            return (
              <li key={u.unit} className="spread">
                <span>
                  Unità {u.unit} · {u.title}
                </span>
                <span>
                  <progress value={done} max={inUnit.length} aria-label={`Unità ${u.unit}: lezioni completate`} />{' '}
                  {done} di {inUnit.length}
                </span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
          Vai alle lezioni
        </button>
      </section>

      <section className="card" aria-labelledby="prog-pieces">
        <h2 id="prog-pieces">Brani</h2>
        {pieces.length === 0 ? (
          <p className="muted">Non hai ancora provato nessun brano.</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Brano</th>
                <th scope="col">Tentativi</th>
                <th scope="col">Completato</th>
                <th scope="col">Ultimo tempo</th>
                <th scope="col">Guida usata</th>
                <th scope="col">Ultima volta</th>
              </tr>
            </thead>
            <tbody>
              {pieces.map((p) => {
                const piece = library.find((x) => x.id === p.pieceId);
                const lastHands = p.lastHands ? handsLabel(p.lastHands, piece?.twoHands ?? false) : null;
                const done = [
                  p.completedWait ? '«Aspetta che suoni»' : null,
                  p.completedTimed ? '«A tempo»' : null,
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
                        <span className="muted">Brano non più disponibile</span>
                      )}
                    </td>
                    <td>{p.attempts}</td>
                    <td>
                      {done.length > 0 ? `✓ ${done.join(' e ')}` : 'Non ancora per intero'}
                      {p.bestCorrectRatio !== null && (
                        <>
                          <br />
                          <span className="small muted">
                            Migliore esecuzione a tempo: {Math.round(p.bestCorrectRatio * 100)}% delle note previste
                            suonate giuste
                          </span>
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
        <h2 id="prog-recent">Risultati recenti</h2>
        {recent.length === 0 ? (
          <p className="muted">Qui compariranno gli ultimi tentativi, con ciò che è stato misurato.</p>
        ) : (
          <ul className="list">
            {recent.map((a) => {
              const name = instrumentName(a.instrumentId);
              const twoHands =
                a.targetKind === 'piece' ? (library.find((x) => x.id === a.targetId)?.twoHands ?? false) : false;
              const hands = handsLabel(a.result.hands, twoHands);
              return (
                <li key={a.id}>
                  <div className="spread">
                    <b>{a.title}</b>
                    <span className="small muted">{formatDate(a.at)}</span>
                  </div>
                  <div className="row small">
                    <span className="chip">{KIND_LABELS[a.targetKind]}</span>
                    <span className="chip">{MODE_LABELS[a.result.mode]}</span>
                    <span className="chip">♩ = {a.result.bpm}</span>
                    {hands && <span className="chip">{hands}</span>}
                    {a.result.loop && <span className="chip">In loop</span>}
                    {a.result.transposedBy !== 0 && <span className="chip">Trasposto</span>}
                    {a.result.demo ? (
                      <span className="chip warn">Demo (senza tastiera MIDI)</span>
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
        <h2 id="prog-limits">Cosa viene misurato e cosa no</h2>
        <p>
          <b>Misurato:</b> quali tasti premi (numero MIDI) e, in modalità «A tempo», quando li premi rispetto al battito.
        </p>
        <p>
          <b>Non misurato:</b> dinamica, legato, uso del pedale, diteggiatura e postura. Dal segnale MIDI l’app non può
          sapere con quale dito suoni: i consigli sulle dita sono indicazioni, non una valutazione.
        </p>
      </section>
    </div>
  );
}
