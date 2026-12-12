import type { Suggestion } from '../../adaptive/rules';
import type { AttemptResult, RetryPassage } from '../../engine/types';
import { transposeLabel } from '../../music/transpose';
import { formatDuration, MODE_LABELS } from '../labels';

interface Props {
  result: AttemptResult;
  /** Esercizio di solo ritmo: valeva qualunque tasto. */
  rhythmOnly?: boolean;
  suggestions: Suggestion[];
  onRetry: () => void;
  onPassage: (passage: RetryPassage) => void;
  onApply: (suggestion: Suggestion) => void;
}

/**
 * Risultato di un tentativo: numeri separati e spiegati (niente percentuale unica),
 * 1–3 passaggi da riprovare con azione diretta, e ciò che l'app non misura.
 */
export function ResultPanel({ result, rhythmOnly, suggestions, onRetry, onPassage, onApply }: Props) {
  const timed = result.mode === 'timed';
  const clean = result.wrongNotes === 0 && result.missed === 0 && result.correctNotes === result.expectedNotes;
  const noun = rhythmOnly ? 'Attacchi riusciti' : 'Note giuste';
  const suggestion = suggestions[0];
  // Fine raggiunta, ma partendo da una battuta successiva: non è un'esecuzione per intero.
  const fromLater = !result.completed && result.passes > 0 && result.startMeasureNumber !== undefined;
  const reachedEnd = result.completed || fromLater;

  return (
    <section className="result" aria-label="Risultato del tentativo">
      <h3>
        {result.completed
          ? `${result.loop ? 'Passaggio completato' : 'Suonato dall’inizio alla fine'}${clean ? ' senza errori' : ''}`
          : fromLater
            ? `Fine raggiunta partendo dalla battuta ${result.startMeasureNumber}`
            : 'Tentativo interrotto prima della fine'}
      </h3>
      <p className="muted small">
        {MODE_LABELS[result.mode]} · {result.bpm} BPM · durata {formatDuration(result.durationMs / 1000)}
        {result.passes > 1 ? ` · ${result.passes} ripetizioni` : ''}
      </p>
      {fromLater && (
        <p className="small">
          Contiamo solo le note dalla battuta {result.startMeasureNumber} in poi: quelle prima non ti sono state
          chieste. {result.loop ? 'Il passaggio' : 'Il brano'} risulta completato quando lo suoni dall’inizio alla
          fine.
        </p>
      )}

      <ul className="stat-list">
        <li>
          <b>
            {result.correctNotes} su {result.expectedNotes}
          </b>
          {noun}
        </li>
        {timed ? (
          <>
            <li>
              <b>{result.onTime}</b>A tempo
            </li>
            <li>
              <b>{result.early}</b>In anticipo
            </li>
            <li>
              <b>{result.late}</b>In ritardo
            </li>
            <li>
              <b>{result.missed}</b>Note mancate
            </li>
            <li>
              <b>{result.wrongNotes}</b>
              {rhythmOnly ? 'Attacchi in più' : 'Note in più o diverse'}
            </li>
          </>
        ) : (
          <>
            <li>
              <b>{result.wrongNotes}</b>Tasti diversi da quelli attesi
            </li>
            <li>
              <b>Non valutato</b>Ritmo e durata delle pause (si misurano in «A tempo»)
            </li>
          </>
        )}
      </ul>

      {result.passages.length > 0 ? (
        <div>
          <h4>Da riprovare</h4>
          {result.passages.map((p) => (
            <div className="passage" key={`${p.startMeasure}-${p.endMeasure}`}>
              <span>{p.text}</span>
              <button
                type="button"
                className="btn small"
                aria-label={`Esercitati su questo passaggio: ${p.text}`}
                onClick={() => onPassage(p)}
              >
                Esercitati su questo passaggio
              </button>
            </div>
          ))}
        </div>
      ) : (
        reachedEnd && <p>Nessun passaggio da segnalare in questo tentativo.</p>
      )}

      {suggestion && (
        <div className="banner info">
          <p>
            <strong>Prossimo passo consigliato: {suggestion.title}</strong>
          </p>
          <p>Perché te lo proponiamo: {suggestion.reason}</p>
          <button type="button" className="btn small primary" onClick={() => onApply(suggestion)}>
            Applica
          </button>
        </div>
      )}

      <div className="row">
        <button type="button" className="btn" onClick={onRetry}>
          Riprova da capo
        </button>
      </div>

      <p className="small muted">
        Cosa non misuriamo: dinamica (forte e piano), legato, pedale, diteggiatura e postura. Rallentare o chiedere
        aiuto non abbassa nessun punteggio.
        {result.demo ? ' Tentativo svolto in modalità demo (tastiera virtuale o tasti del computer).' : ''}
        {result.transposedBy !== 0 ? ` Versione trasposta: ${transposeLabel(result.transposedBy)}.` : ''}
      </p>
    </section>
  );
}
