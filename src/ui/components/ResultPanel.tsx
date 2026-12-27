import type { Suggestion } from '../../adaptive/rules';
import type { AttemptResult, RetryPassage } from '../../engine/types';
import { transposeLabel } from '../../music/transpose';
import { formatDuration, MODE_LABELS } from '../labels';
import { tr } from '../../i18n';

const TOUCH_ADVICE_BELOW = 0.8;

interface Props {
  result: AttemptResult;
  /** Esercizio di solo ritmo: valeva qualunque tasto. */
  rhythmOnly?: boolean;
  /** Lo spartito chiede legato o staccato (archi, puntini) nelle mani suonate. */
  touchAsked?: boolean;
  /** Lo spartito ha segni di dinamica da confrontare. */
  dynamicsAsked?: boolean;
  suggestions: Suggestion[];
  onRetry: () => void;
  onPassage: (passage: RetryPassage) => void;
  onApply: (suggestion: Suggestion) => void;
}

/**
 * Risultato di un tentativo: numeri separati e spiegati (niente percentuale unica),
 * 1–3 passaggi da riprovare con azione diretta, e ciò che l'app non misura.
 */
export function ResultPanel({ result, rhythmOnly, touchAsked, dynamicsAsked, suggestions, onRetry, onPassage, onApply }: Props) {
  const timed = result.mode === 'timed';
  const clean = result.wrongNotes === 0 && result.missed === 0 && result.correctNotes === result.expectedNotes;
  const noun = rhythmOnly ? tr('Attacchi riusciti') : tr('Note giuste');
  const suggestion = suggestions[0];
  // Fine raggiunta, ma partendo da una battuta successiva: non è un'esecuzione per intero.
  const fromLater = !result.completed && result.passes > 0 && result.startMeasureNumber !== undefined;
  const reachedEnd = result.completed || fromLater;
  const touch = result.touch;
  const dynamics = result.dynamics;
  // Sotto questa parte di passaggi riusciti arriva il consiglio su come correggere il tocco.
  const weak = (c: { ok: number; total: number } | undefined) => !!c && c.ok < c.total * TOUCH_ADVICE_BELOW;

  return (
    <section className="result" aria-label={tr('Risultato del tentativo')}>
      <h3>
        {result.completed
          ? result.loop
            ? clean ? tr('Passaggio completato senza errori') : tr('Passaggio completato')
            : clean ? tr('Suonato dall’inizio alla fine senza errori') : tr('Suonato dall’inizio alla fine')
          : fromLater
            ? tr('Fine raggiunta partendo dalla battuta {0}', result.startMeasureNumber ?? '')
            : tr('Tentativo interrotto prima della fine')}
      </h3>
      <p className="muted small">{tr('{0} · {1} BPM · durata {2}{3}', MODE_LABELS[result.mode], result.bpm, formatDuration(result.durationMs / 1000), result.passes > 1 ? tr(' · {0} ripetizioni', result.passes) : '')}</p>
      {fromLater && (
        <p className="small">
          {tr('Contiamo solo le note dalla battuta {0} in poi: quelle prima non ti sono state chieste.', result.startMeasureNumber ?? '')}{' '}
          {result.loop ? tr('Il passaggio risulta completato quando lo suoni dall’inizio alla fine.') : tr('Il brano risulta completato quando lo suoni dall’inizio alla fine.')}
        </p>
      )}

      <ul className="stat-list">
        <li>
          <b>{tr('{0} su {1}', result.correctNotes, result.expectedNotes)}</b>
          {noun}
        </li>
        {timed ? (
          <>
            <li>
              <b>{result.onTime}</b>{tr('A tempo')}
            </li>
            <li>
              <b>{result.early}</b>{tr('In anticipo')}
            </li>
            <li>
              <b>{result.late}</b>{tr('In ritardo')}
            </li>
            <li>
              <b>{result.missed}</b>{tr('Note mancate')}
            </li>
            <li>
              <b>{result.wrongNotes}</b>
              {rhythmOnly ? tr('Attacchi in più') : tr('Note in più o diverse')}
            </li>
          </>
        ) : (
          <>
            <li>
              <b>{result.wrongNotes}</b>{tr('Tasti diversi da quelli attesi')}
            </li>
            <li>
              <b>{tr('Non valutato')}</b>{tr('Ritmo e durata delle pause (si misurano in «A tempo»)')}
            </li>
          </>
        )}
      </ul>

      {touch && (
        <div className="touch-result">
          <h4>{tr('Il tocco')}</h4>
          <ul className="stat-list">
            {touch.legato && (
              <li>
                <b>{tr('{0} su {1}', touch.legato.ok, touch.legato.total)}</b>
                {tr('Note unite alla successiva sotto l’arco')}
              </li>
            )}
            {touch.staccato && (
              <li>
                <b>{tr('{0} su {1}', touch.staccato.ok, touch.staccato.total)}</b>
                {tr('Note staccate lasciate presto')}
              </li>
            )}
          </ul>
          {weak(touch.legato) && <p className="small">{tr('Per legare, tieni giù ogni tasto finché non è sceso il successivo: tra le due note non deve restare silenzio.')}</p>}
          {weak(touch.staccato) && <p className="small">{tr('Per lo staccato, lascia il tasto appena lo hai toccato: la nota deve durare meno di metà del suo valore.')}</p>}
          {!weak(touch.legato) && !weak(touch.staccato) && <p className="small">{tr('Il tocco è quello scritto sullo spartito.')}</p>}
        </div>
      )}
      {!touch && touchAsked && (
        <p className="small muted">{tr('Legato e staccato non sono stati misurati: servono la tastiera collegata con il cavo e almeno tre passaggi suonati. Ascoltali tu.')}</p>
      )}

      {dynamics && (
        <div className="touch-result">
          <h4>{tr('La dinamica')}</h4>
          <ul className="stat-list">
            <li>
              <b>{tr('{0} su {1}', dynamics.ok, dynamics.total)}</b>
              {tr('Cambi di dinamica che si sentono')}
            </li>
          </ul>
          <p className="small">
            {dynamics.ok / dynamics.total < 0.8
              ? tr('Esagera la differenza: nel piano abbassa il tasto lentamente, nel forte lascia cadere il peso del braccio. Chi ascolta deve accorgersi del cambio senza guardare lo spartito.')
              : tr('Piano e forte si distinguono come sono scritti.')}
          </p>
        </div>
      )}
      {!dynamics && dynamicsAsked && (
        <p className="small muted">{tr('La dinamica non è stata misurata: servono la tastiera collegata con il cavo, con la risposta al tocco attiva, e almeno tre note per ogni tratto. Ascoltala tu.')}</p>
      )}

      {result.passages.length > 0 ? (
        <div>
          <h4>{tr('Da riprovare')}</h4>
          {result.passages.map((p) => (
            <div className="passage" key={`${p.startMeasure}-${p.endMeasure}`}>
              <span>{p.text}</span>
              <button
                type="button"
                className="btn small"
                aria-label={tr('Esercitati su questo passaggio: {0}', p.text)}
                onClick={() => onPassage(p)}
              >
                {tr('Esercitati su questo passaggio')}
              </button>
            </div>
          ))}
        </div>
      ) : (
        reachedEnd && <p>{tr('Nessun passaggio da segnalare in questo tentativo.')}</p>
      )}

      {suggestion && (
        <div className="banner info">
          <p>
            <strong>{tr('Prossimo passo consigliato: {0}', suggestion.title)}</strong>
          </p>
          <p>{tr('Perché te lo proponiamo: {0}', suggestion.reason)}</p>
          <button type="button" className="btn small primary" onClick={() => onApply(suggestion)}>
            {tr('Applica')}
          </button>
        </div>
      )}

      <div className="row">
        <button type="button" className="btn" onClick={onRetry}>
          {tr('Riprova da capo')}
        </button>
      </div>

      <p className="small muted">
        {dynamics && touch
          ? tr('Cosa non misuriamo qui: pedale, diteggiatura e postura. Rallentare o chiedere aiuto non abbassa nessun punteggio.{0}{1}', result.demo ? tr(' Tentativo svolto in modalità demo (tastiera virtuale o tasti del computer).') : '', result.transposedBy !== 0 ? tr(' Versione trasposta: {0}.', transposeLabel(result.transposedBy)) : '')
          : dynamics
            ? tr('Cosa non misuriamo qui: legato, pedale, diteggiatura e postura. Rallentare o chiedere aiuto non abbassa nessun punteggio.{0}{1}', result.demo ? tr(' Tentativo svolto in modalità demo (tastiera virtuale o tasti del computer).') : '', result.transposedBy !== 0 ? tr(' Versione trasposta: {0}.', transposeLabel(result.transposedBy)) : '')
            : touch
              ? tr('Cosa non misuriamo qui: dinamica (si allena in Allenamento), pedale, diteggiatura e postura. Rallentare o chiedere aiuto non abbassa nessun punteggio.{0}{1}', result.demo ? tr(' Tentativo svolto in modalità demo (tastiera virtuale o tasti del computer).') : '', result.transposedBy !== 0 ? tr(' Versione trasposta: {0}.', transposeLabel(result.transposedBy)) : '')
              : tr('Cosa non misuriamo qui: dinamica (si allena in Allenamento), legato, pedale, diteggiatura e postura. Rallentare o chiedere aiuto non abbassa nessun punteggio.{0}{1}', result.demo ? tr(' Tentativo svolto in modalità demo (tastiera virtuale o tasti del computer).') : '', result.transposedBy !== 0 ? tr(' Versione trasposta: {0}.', transposeLabel(result.transposedBy)) : '')}
      </p>
    </section>
  );
}
