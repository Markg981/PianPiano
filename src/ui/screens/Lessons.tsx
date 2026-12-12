import { LESSONS, nextLesson, UNITS } from '../../content/lessons';
import { useApp } from '../state';

/** Elenco delle lezioni per unità. Nessuna lezione è bloccata: il percorso è una proposta. */
export function Lessons() {
  const { profile, lessonProgress, navigate } = useApp();
  if (!profile) return null;

  const status = new Map(lessonProgress.map((p) => [p.lessonId, p.status]));
  const completed = lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId);
  const next = nextLesson(profile.startUnit, completed);

  return (
    <div className="stack">
      <h1>Lezioni</h1>
      <p className="muted">
        Sette unità, dai gruppi di tasti neri ai primi accordi. Nessuna lezione è bloccata: puoi aprirle nell’ordine che
        preferisci e cambiare il punto di partenza dalle Impostazioni.
      </p>

      {UNITS.map((u) => (
        <section className="card" key={u.unit} aria-labelledby={`unit-${u.unit}`}>
          <div className="spread">
            <h2 id={`unit-${u.unit}`}>
              Unità {u.unit} · {u.title}
            </h2>
            {u.unit - 1 === profile.startUnit && <span className="badge info">Il tuo punto di partenza</span>}
          </div>
          <p className="muted">{u.summary}</p>
          <ul className="list">
            {LESSONS.filter((l) => l.unit === u.unit).map((l) => {
              const s = status.get(l.id);
              return (
                <li key={l.id} className="spread">
                  <div>
                    <b>{l.title}</b>
                    <br />
                    <span className="small muted">
                      {l.goal} · circa {l.minutes} min
                    </span>
                  </div>
                  <div className="row">
                    {next?.id === l.id && <span className="badge info">Prossima</span>}
                    {s === 'completed' && <span className="badge ok">✓ Completata</span>}
                    {s === 'started' && <span className="badge warn">Iniziata</span>}
                    <button type="button" className="btn" onClick={() => navigate({ name: 'lesson', id: l.id })}>
                      {s === 'completed' ? 'Ripassa' : s === 'started' ? 'Continua' : 'Apri'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
