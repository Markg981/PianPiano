import { useEffect, useMemo } from 'react';
import { LESSONS } from '../../content/lessons';
import { milestones, nearestMilestone, reachMilestones, studyFacts, type Milestone } from '../../course/rewards';
import { localDay } from '../../training/daily';
import { useApp } from '../state';
import { localeTag, tr } from '../../i18n';

export interface MilestoneView extends Milestone {
  /** Quando è stato raggiunto; null se non ancora. */
  at: number | null;
}

/**
 * Traguardi del profilo attivo. Quelli appena superati vengono scritti nel profilo, così restano
 * raggiunti anche quando l'archivio non conserva più i tentativi da cui sono nati.
 */
export function useMilestones(): { list: MilestoneView[]; done: number; next: MilestoneView | null; today: MilestoneView[] } {
  const { profile, lessonProgress, pieceProgress, attempts, library, recordings, updateProfile } = useApp();
  const stored = profile?.milestones;
  const training = profile?.training;
  const twoHandsIds = useMemo(() => new Set(library.filter((p) => p.twoHands).map((p) => p.id)), [library]);
  const computed = useMemo(
    () => milestones(studyFacts({ lessonsTotal: LESSONS.length, lessonProgress, pieceProgress, attempts, twoHandsIds, recordings: recordings.length, training })),
    [lessonProgress, pieceProgress, attempts, twoHandsIds, recordings.length, training],
  );
  const outcome = useMemo(() => reachMilestones(computed, stored ?? {}, Date.now()), [computed, stored]);

  useEffect(() => {
    if (outcome.fresh.length > 0) void updateProfile({ milestones: outcome.reached });
  }, [outcome, updateProfile]);

  return useMemo(() => {
    const day = localDay(Date.now());
    const list = computed.map((m): MilestoneView => {
      const at = outcome.reached[m.id] ?? null;
      return at === null ? { ...m, at } : { ...m, done: true, progress: undefined, ratio: 1, at };
    });
    return {
      list,
      done: list.filter((m) => m.done).length,
      next: nearestMilestone(list),
      today: list.filter((m) => m.at !== null && localDay(m.at) === day),
    };
  }, [computed, outcome]);
}

const DAY = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });

/** Elenco completo, per la schermata Progressi. */
export function MilestonesCard() {
  const { list, done } = useMilestones();
  return (
    <section className="card" aria-labelledby="goals-title">
      <div className="spread">
        <h2 id="goals-title">{tr('Traguardi')}</h2>
        <span className="small muted">{tr('{0} di {1} raggiunti', done, list.length)}</span>
      </div>
      <ul className="goals">
        {list.map((m) => (
          <li key={m.id} className={m.done ? 'done' : undefined}>
            <span className="goal-mark" aria-hidden="true">
              {m.done && (
                <svg viewBox="0 0 16 16" width="12" height="12">
                  <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span>
              {m.title}
              <span className="visually-hidden">{m.done ? tr(', raggiunto') : tr(', da raggiungere')}</span>
            </span>
            <span className="small muted goal-when">{m.at !== null ? DAY.format(m.at) : (m.progress ?? '')}</span>
          </li>
        ))}
      </ul>
      <p className="small muted">
        {tr('I traguardi segnano ciò che hai imparato e i giorni in cui hai suonato. Non scadono: saltare un giorno non toglie nulla.')}
      </p>
    </section>
  );
}

/** Versione breve per «Oggi»: che cosa si è raggiunto oggi e qual è il traguardo più vicino. */
export function MilestonesBrief({ onOpen }: { onOpen: () => void }) {
  const { list, done, next, today } = useMilestones();
  return (
    <section className="card" aria-labelledby="goals-brief">
      <div className="spread">
        <h2 id="goals-brief">{tr('Traguardi')}</h2>
        <span className="small muted">{tr('{0} di {1} raggiunti', done, list.length)}</span>
      </div>
      {today.length > 0 && (
        <div className="banner ok" role="status">
          <p>
            <b>{tr('Raggiunto oggi:')}</b> {today.map((m) => m.title).join(' · ')}
          </p>
        </div>
      )}
      {next ? (
        <p>
          {tr('Il più vicino:')} <b>{next.title}</b>
          {next.progress ? ` (${next.progress})` : ''}
        </p>
      ) : (
        <p>{tr('Li hai raggiunti tutti.')}</p>
      )}
      <button type="button" className="btn ghost" onClick={onOpen}>
        {tr('Vedi tutti i traguardi')}
      </button>
    </section>
  );
}
