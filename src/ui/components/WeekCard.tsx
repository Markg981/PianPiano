import { DEFAULT_WEEK_GOAL, WEEK_GOALS, weeks } from '../../training/week';
import { useApp } from '../state';
import { localeTag, plural, tr } from '../../i18n';

const DAY_LETTER = new Intl.DateTimeFormat(localeTag(), { weekday: 'narrow' });
const DAY_LONG = new Intl.DateTimeFormat(localeTag(), { weekday: 'long', day: 'numeric', month: 'long' });

/** Con che giorno comincia la settimana dove vive chi usa l'app; se il browser non lo sa, lunedì. */
function firstDay(): number {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    return l.getWeekInfo?.().firstDay ?? l.weekInfo?.firstDay ?? 1;
  } catch {
    return 1;
  }
}

/** Il ritmo della settimana: una riga in «Oggi», il calendario delle ultime settimane in «Progressi». */
export function WeekCard({ full = false }: { full?: boolean }) {
  const { profile, updateProfile } = useApp();
  if (!profile) return null;
  const goal = profile.training?.weekGoal ?? DEFAULT_WEEK_GOAL;
  const list = weeks(profile.training?.days ?? [], Date.now(), full ? 8 : 1, firstDay());
  const now = list[list.length - 1];
  const reached = now.played >= goal;
  return (
    <section className="card week" aria-labelledby="week-title">
      <div className="spread">
        <h2 id="week-title">{tr('Questa settimana')}</h2>
        <span className={`small ${reached ? 'badge ok' : 'muted'}`}>
          {reached ? tr('✓ Obiettivo raggiunto: {0}', plural(now.played, tr('giorno'), tr('giorni'))) : tr('{0} di {1} giorni', now.played, goal)}
        </span>
      </div>
      <div className="week-grid">
        <div className="week-row" aria-hidden="true">
          {now.days.map((d) => (
            <span key={d.day} className="week-name">
              {DAY_LETTER.format(d.at)}
            </span>
          ))}
        </div>
        {list.map((w) => (
          <div className="week-row" key={w.days[0].day} role="img" aria-label={tr('Settimana dal {0}: suonato in {1}', DAY_LONG.format(w.days[0].at), plural(w.played, tr('giorno'), tr('giorni')))}>
            {w.days.map((d) => (
              <span key={d.day} title={DAY_LONG.format(d.at)} className={`week-day${d.played ? ' played' : ''}${d.today ? ' today' : ''}${d.future ? ' future' : ''}`}>
                {full || d.today ? d.at.getDate() : ''}
              </span>
            ))}
            {full && <span className="week-mark">{w.played >= goal ? '✓' : ''}</span>}
          </div>
        ))}
      </div>
      {full && (
        <label className="field week-goal">
          <span>{tr('Quanti giorni alla settimana vuoi suonare?')}</span>
          <select className="inline" value={goal} onChange={(e) => void updateProfile({ training: { ...profile.training, weekGoal: Number(e.target.value) } })}>
            {WEEK_GOALS.map((g) => (
              <option key={g} value={g}>
                {tr('{0} giorni', g)}
              </option>
            ))}
          </select>
        </label>
      )}
      {full && <p className="small muted">{tr('Ogni settimana ricomincia da capo: un giorno saltato non toglie nulla. Pochi minuti, ma spesso, valgono più di una sessione lunga.')}</p>}
    </section>
  );
}
