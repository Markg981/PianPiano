import { useEffect, useMemo } from 'react';
import type { Lesson } from '../../content/lessons';
import { buildDaily, localDay, type DailyItem } from '../../training/daily';
import type { LibraryPiece } from '../../content/packs';
import { playableOn } from '../../instruments/fit';
import { slowBpm } from '../../training/study';
import { nextLight } from '../../training/lights';
import { useApp, type Route } from '../state';
import { tr } from '../../i18n';

function routeOf(item: DailyItem, library: LibraryPiece[]): Route {
  const t = item.target;
  switch (t.type) {
    case 'technique':
    case 'sight':
    case 'ear':
    case 'lights':
      return { name: 'train', tab: t.type };
    case 'review':
      return { name: 'review' };
    case 'lesson':
      return { name: 'lesson', id: t.id };
    case 'learn':
      return { name: 'learn', pieceId: t.pieceId };
    case 'piece':
      {
        const score = t.slow ? library.find((p) => p.id === t.pieceId)?.score : undefined;
        return { name: 'practice', pieceId: t.pieceId, preset: score ? { mode: 'timed', bpm: slowBpm(score), hands: 'both', slow: true } : undefined };
      }
  }
}

/** Sessione del giorno: si decide una volta al mattino e resta quella fino a sera. */
export function DailyCard({ lesson }: { lesson: Lesson | null }) {
  const { profile, instrument, range, leds, library, pieceProgress, updateProfile, navigate } = useApp();
  const today = localDay(Date.now());
  const saved = profile?.training?.daily;
  const fresh = useMemo(
    () =>
      !profile || saved?.day === today
        ? null
        : buildDaily({
            minutes: profile.minutesPerSession,
            now: Date.now(),
            library,
            progress: pieceProgress,
            favorites: profile.favorites,
            lesson: lesson ? { id: lesson.id, title: lesson.title } : null,
            playable: (p) => playableOn(p, range, pieceProgress.find((x) => x.pieceId === p.id)?.transpositions[instrument?.id ?? 'default']),
            light: leds.enabled ? nextLight(profile.training?.lights) : null,
          }),
    [profile, saved?.day, today, library, pieceProgress, lesson, leds.enabled, range, instrument?.id],
  );
  const items = (saved?.day === today ? saved.items : (fresh ?? [])).filter(
    (i) => !('pieceId' in i.target) || library.some((p) => p.id === (i.target as { pieceId: string }).pieceId),
  );
  const done = saved?.day === today ? saved.done : [];

  useEffect(() => {
    if (!profile || !fresh) return;
    void updateProfile({ training: { ...profile.training, daily: { day: today, items: fresh, done: [] } } });
  }, [profile, fresh, today, updateProfile]);

  if (!profile || items.length === 0) return null;
  const next = items.find((i) => !done.includes(i.id));
  const minutes = items.reduce((s, i) => s + i.minutes, 0);
  const weekAgo = localDay(Date.now() - 6 * 86400000);
  const week = (profile.training?.days ?? []).filter((d) => d >= weekAgo).length;

  return (
    <section className="card accent" aria-labelledby="daily-title">
      <div className="spread">
        <h2 id="daily-title">{next ? tr('La sessione di oggi') : tr('Sessione di oggi completata')}</h2>
        <span className="small muted">{tr('circa {0} minuti{1}', minutes, week === 0 ? '' : week === 1 ? tr(', un giorno di pratica negli ultimi 7') : tr(', {0} giorni di pratica negli ultimi 7', week))}</span>
      </div>
      <ol className="daily">
        {items.map((i) => {
          const ok = done.includes(i.id);
          return (
            <li key={i.id} className={ok ? 'done' : i === next ? 'next' : undefined}>
              <span className="daily-min" aria-hidden="true">
                {ok ? '✓' : `${i.minutes}′`}
              </span>
              <span className="daily-text">
                <b>{i.title}</b>
                {ok && <span className="visually-hidden"> {tr('(fatto)')}</span>}
                <span className="small muted">{i.reason}</span>
              </span>
              <button
                type="button"
                className={`btn small${i === next ? ' primary' : ' ghost'}`}
                aria-label={`${ok ? tr('Rifai') : tr('Inizia')}: ${i.title}`}
                onClick={() => navigate(routeOf(i, library))}
              >
                {ok ? tr('Rifai') : tr('Inizia')}
              </button>
            </li>
          );
        })}
      </ol>
      {!next && <p>{tr('Puoi fermarti qui, oppure suonare quello che ti va.')}</p>}
    </section>
  );
}
