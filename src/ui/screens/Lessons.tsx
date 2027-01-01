import { LESSONS, nextLesson, UNITS } from '../../content/lessons';
import { LevelBadge, LevelProgramme, useLevels } from '../components/Levels';
import { CertificateButton } from '../components/Certificate';
import { LightsCard } from '../train/Lights';
import { TheoryCard } from '../train/Theory';
import { useCoverage } from '../components/InstrumentTraits';
import { keyCount } from '../../music/range';
import { useApp } from '../state';
import { tr } from '../../i18n';

/**
 * Il percorso: livelli, ciascuno con il suo programma (lezioni, repertorio, tecnica, lettura,
 * orecchio) e le sue unità. Nessuna lezione è bloccata: il percorso è una proposta.
 */
export function Lessons() {
  const { profile, instrument, range, lessonProgress, navigate } = useApp();
  const levels = useLevels();
  const coverage = useCoverage(range);
  if (!profile) return null;

  const status = new Map(lessonProgress.map((p) => [p.lessonId, p.status]));
  const completed = lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId);
  const next = nextLesson(profile.startUnit, completed);

  return (
    <div className="stack">
      <h1>{tr('Lezioni')}</h1>
      <p className="muted">
        {tr('Otto livelli e trentadue unità, dai gruppi di tasti neri ai brani d’autore. Ogni livello ha il suo programma, come a lezione: lezioni, brani a scelta, tecnica, lettura e orecchio. Nessuna lezione è bloccata: puoi aprirle nell’ordine che preferisci e cambiare il punto di partenza dalle Impostazioni.')}
      </p>

      <div className="fit-note spread">
        <p>
          {instrument ? tr('Lezioni per «{0}», {1} tasti.', instrument.name, keyCount(range)) : tr('Lezioni per una tastiera da {0} tasti: dimmi quale hai e le adatto alla tua.', keyCount(range))}{' '}
          {coverage.count.whole === coverage.lessons ? tr('Si suonano tutte come sono scritte.') : tr('{0} su {1} sono adattate ai tuoi tasti.', coverage.lessons - coverage.count.whole, coverage.lessons)}
        </p>
        <button type="button" className="btn small" onClick={() => navigate({ name: 'instrument' })}>{instrument ? tr('Cambia tastiera') : tr('Scegli la tastiera')}</button>
      </div>

      <LightsCard />
      <TheoryCard />

      {levels.list.map((lv) => (
        <section className="card study-level" key={lv.level.id} aria-labelledby={`level-${lv.level.id}`}>
          <div className="spread">
            <h2 id={`level-${lv.level.id}`}>{tr('Livello {0} · {1}', lv.number, lv.level.title)}</h2>
            <div className="row">
              <LevelBadge status={lv} />
              {lv.at !== null && <CertificateButton data={{ name: profile.name, number: lv.number, title: lv.level.title, aim: lv.level.aim, at: lv.at }} />}
            </div>
          </div>
          <details open={lv.level.id === levels.current.level.id}>
            <summary>{tr('Programma del livello')}</summary>
            <LevelProgramme status={lv} />
          </details>

          <details open={lv.level.id === levels.current.level.id}>
            <summary>{tr('Lezioni del livello')}</summary>
            {UNITS.filter((u) => lv.level.units.includes(u.unit)).map((u) => (
              <div className="unit" key={u.unit}>
                <div className="spread">
                  <h3 id={`unit-${u.unit}`}>{tr('Unità {0} · {1}', u.unit, u.title)}</h3>
                  {u.unit - 1 === profile.startUnit && <span className="badge info">{tr('Il tuo punto di partenza')}</span>}
                </div>
                <p className="muted">{u.summary}</p>
                <ul className="list" aria-labelledby={`unit-${u.unit}`}>
                  {LESSONS.filter((l) => l.unit === u.unit).map((l) => {
                    const s = status.get(l.id);
                    const fit = coverage.fits.get(l.id)?.kind;
                    return (
                      <li key={l.id} className="spread">
                        <div>
                          <b>{l.title}</b>
                          <br />
                          <span className="small muted">{tr('{0} · circa {1} min', l.goal, l.minutes)}</span>
                        </div>
                        <div className="row">
                          {fit === 'octave' && <span className="badge">{tr('In un’altra ottava')}</span>}
                          {fit === 'hands' && <span className="badge">{tr('Mani separate')}</span>}
                          {fit === 'fold' && <span className="badge">{tr('Ottave adattate')}</span>}
                          {fit === 'screen' && <span className="badge warn">{tr('Mancano dei tasti')}</span>}
                          {next?.id === l.id && <span className="badge info">{tr('Prossima')}</span>}
                          {s === 'completed' && <span className="badge ok">{tr('✓ Completata')}</span>}
                          {s === 'started' && <span className="badge warn">{tr('Iniziata')}</span>}
                          <button type="button" className="btn" onClick={() => navigate({ name: 'lesson', id: l.id })}>
                            {s === 'completed' ? tr('Ripassa') : s === 'started' ? tr('Continua') : tr('Apri')}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </details>
        </section>
      ))}
    </div>
  );
}
