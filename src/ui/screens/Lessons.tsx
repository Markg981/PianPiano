import { LESSONS, nextLesson, UNITS } from '../../content/lessons';
import { LevelBadge, LevelProgramme, useLevels } from '../components/Levels';
import { useApp } from '../state';
import { tr } from '../../i18n';

/**
 * Il percorso: livelli, ciascuno con il suo programma (lezioni, repertorio, tecnica, lettura,
 * orecchio) e le sue unità. Nessuna lezione è bloccata: il percorso è una proposta.
 */
export function Lessons() {
  const { profile, lessonProgress, navigate } = useApp();
  const levels = useLevels();
  if (!profile) return null;

  const status = new Map(lessonProgress.map((p) => [p.lessonId, p.status]));
  const completed = lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId);
  const next = nextLesson(profile.startUnit, completed);

  return (
    <div className="stack">
      <h1>{tr('Lezioni')}</h1>
      <p className="muted">
        {tr('Quattro livelli e sedici unità, dai gruppi di tasti neri al basso albertino. Ogni livello ha il suo programma, come a lezione: lezioni, brani a scelta, tecnica, lettura e orecchio. Nessuna lezione è bloccata: puoi aprirle nell’ordine che preferisci e cambiare il punto di partenza dalle Impostazioni.')}
      </p>

      {levels.list.map((lv) => (
        <section className="card study-level" key={lv.level.id} aria-labelledby={`level-${lv.level.id}`}>
          <div className="spread">
            <h2 id={`level-${lv.level.id}`}>{tr('Livello {0} · {1}', lv.number, lv.level.title)}</h2>
            <LevelBadge status={lv} />
          </div>
          <details open={lv.level.id === levels.current.level.id}>
            <summary>{tr('Programma del livello')}</summary>
            <LevelProgramme status={lv} />
          </details>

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
                  return (
                    <li key={l.id} className="spread">
                      <div>
                        <b>{l.title}</b>
                        <br />
                        <span className="small muted">{tr('{0} · circa {1} min', l.goal, l.minutes)}</span>
                      </div>
                      <div className="row">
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
        </section>
      ))}
    </div>
  );
}
