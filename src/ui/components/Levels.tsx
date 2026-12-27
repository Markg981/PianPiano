import { useEffect, useMemo } from 'react';
import { currentLevel, levelKey, levelStatuses, nextItem, passLevels, scaleGoal, type LevelItem, type LevelStatus } from '../../course/levels';
import { keyName } from '../../music/pitch';
import { localDay } from '../../training/daily';
import { TECHNIQUE_KEYS } from '../../training/technique';
import { useApp, type Route } from '../state';
import { localeInfo, localeTag, tr } from '../../i18n';

const DAY = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });

export interface LevelView extends LevelStatus {
  /** Quando è stato superato; null se non ancora. */
  at: number | null;
}

/**
 * Il programma di studio del profilo attivo. Un livello appena superato viene scritto nel profilo
 * (insieme ai traguardi): resta superato anche se poi lettura o orecchio scendono di livello.
 */
export function useLevels(): { list: LevelView[]; current: LevelView; today: LevelView[] } {
  const { profile, lessonProgress, pieceProgress, updateProfile } = useApp();
  const stored = profile?.milestones;
  const training = profile?.training;
  const band = profile?.ageBand ?? 'adult';
  const computed = useMemo(() => levelStatuses({ band, lessonProgress, pieceProgress, training }), [band, lessonProgress, pieceProgress, training]);
  const outcome = useMemo(() => passLevels(computed, stored ?? {}, Date.now()), [computed, stored]);

  useEffect(() => {
    if (outcome.fresh.length > 0) void updateProfile({ milestones: outcome.reached });
  }, [outcome, updateProfile]);

  return useMemo(() => {
    const day = localDay(Date.now());
    const list = computed.map((s): LevelView => ({ ...s, at: outcome.reached[levelKey(s.level)] ?? null }));
    const now = currentLevel(computed, outcome.reached);
    return {
      list,
      current: list.find((l) => l.level.id === now.level.id) ?? list[0],
      today: list.filter((l) => l.at !== null && localDay(l.at) === day),
    };
  }, [computed, outcome]);
}

/** Che cosa chiede una voce del programma e a che punto si è, in parole. */
function itemText(item: LevelItem, status: LevelStatus, band: Parameters<typeof scaleGoal>[1], naming: Parameters<typeof keyName>[1]): { title: string; detail: string } {
  switch (item.kind) {
    case 'lessons':
      return { title: tr('Lezioni'), detail: tr('{0} di {1} completate', item.value, item.goal) };
    case 'repertoire':
      return {
        title: tr('Repertorio'),
        detail: status.level.timed
          ? tr('{0} di {1} brani a tua scelta, suonati fino in fondo in «A tempo»', item.value, item.goal)
          : tr('{0} di {1} brani a tua scelta, suonati fino in fondo', item.value, item.goal),
      };
    case 'scale': {
      const key = TECHNIQUE_KEYS.find((k) => k.id === status.level.scale?.key);
      const name = key ? keyName(key, naming) : '';
      const goal = scaleGoal(status.level, band);
      return {
        title: tr('Tecnica'),
        detail: item.done || item.value === 0 ? tr('Scala di {0} a {1} BPM, anche con una mano sola', name, goal) : tr('Scala di {0} a {1} BPM, anche con una mano sola: sei a {2}', name, goal, item.value),
      };
    }
    case 'sight':
      return { title: tr('Lettura a prima vista'), detail: item.done ? tr('Livello {0} raggiunto', item.goal) : tr('Arriva al livello {0}: sei al livello {1}', item.goal, item.value) };
    default:
      return { title: tr('Orecchio'), detail: item.done ? tr('«Ritrova la nota»: livello {0} raggiunto', item.goal) : tr('«Ritrova la nota»: arriva al livello {0}, sei al livello {1}', item.goal, item.value) };
  }
}

function itemRoute(item: LevelItem, status: LevelStatus): Route {
  switch (item.kind) {
    case 'lessons':
      return status.lessonsLeft[0] ? { name: 'lesson', id: status.lessonsLeft[0] } : { name: 'lessons' };
    case 'repertoire': {
      const next = status.level.repertoire.find((id) => !status.piecesDone.includes(id));
      return next ? { name: 'practice', pieceId: next } : { name: 'library' };
    }
    case 'scale':
      return { name: 'train', tab: 'technique' };
    case 'sight':
      return { name: 'train', tab: 'sight' };
    default:
      return { name: 'train', tab: 'ear' };
  }
}

/** Il programma di un livello: le voci da portare a termine, con il punto a cui si è. */
export function LevelProgramme({ status }: { status: LevelView }) {
  const { profile, library, navigate } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const band = profile?.ageBand ?? 'adult';
  const titles = new Map(library.map((p) => [p.id, p.title]));
  return (
    <div className="programme">
      <p className="small">
        <b>{tr('Alla fine del livello:')}</b> {status.level.aim}
      </p>
      <ul className="goals">
        {status.items.map((item) => {
          const text = itemText(item, status, band, naming);
          return (
            <li key={item.kind} className={item.done ? 'done' : undefined}>
              <span className="goal-mark" aria-hidden="true">
                {item.done && (
                  <svg viewBox="0 0 16 16" width="12" height="12">
                    <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              <span>
                <b>{text.title}</b>
                <span className="small"> · {text.detail}</span>
                <span className="visually-hidden">{item.done ? tr(', raggiunto') : tr(', da raggiungere')}</span>
              </span>
              {item.done ? (
                <span />
              ) : (
                <button type="button" className="btn small" aria-label={tr('{0}: continua', text.title)} onClick={() => navigate(itemRoute(item, status))}>
                  {tr('Continua')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="small muted">{tr('Brani del programma (scegline {0}):', status.level.need)}</p>
      <ul className="piece-picks">
        {status.level.repertoire
          .filter((id) => titles.has(id))
          .map((id) => (
            <li key={id}>
              <button type="button" className={status.piecesDone.includes(id) ? 'chip ok' : 'chip'} onClick={() => navigate({ name: 'practice', pieceId: id })}>
                {status.piecesDone.includes(id) ? '✓ ' : ''}
                {titles.get(id)}
              </button>
            </li>
          ))}
      </ul>
      <p className="small">
        <b>{tr('Il consiglio del maestro:')}</b> {status.level.advice}
      </p>
    </div>
  );
}

/** Stato di un livello, in una riga: superato (con la data), in corso, da cominciare. */
export function LevelBadge({ status }: { status: LevelView }) {
  if (status.at !== null) return <span className="badge ok">{tr('✓ Superato il {0}', DAY.format(new Date(status.at)))}</span>;
  if (status.ratio > 0) return <span className="badge info">{tr('In corso: {0}%', Math.round(status.ratio * 100))}</span>;
  return <span className="badge">{tr('Da cominciare')}</span>;
}

/** Versione breve per «Oggi»: a che livello si è e che cosa manca per superarlo. */
export function LevelBrief({ onOpen }: { onOpen: () => void }) {
  const { profile, navigate } = useApp();
  const { list, current, today } = useLevels();
  const naming = profile?.naming ?? localeInfo().naming;
  const band = profile?.ageBand ?? 'adult';
  const all = list.every((l) => l.at !== null);
  const next = nextItem(current);
  const text = next ? itemText(next, current, band, naming) : null;
  return (
    <section className="card" aria-labelledby="level-brief">
      <div className="spread">
        <h2 id="level-brief">{tr('Livello {0} · {1}', current.number, current.level.title)}</h2>
        <span className="small muted">{tr('{0} di {1} livelli superati', list.filter((l) => l.at !== null).length, list.length)}</span>
      </div>
      {today.length > 0 && (
        <div className="banner ok" role="status">
          <p>
            <b>{tr('Superato oggi:')}</b> {today.map((l) => tr('Livello {0} · {1}', l.number, l.level.title)).join(' · ')}
          </p>
        </div>
      )}
      {all ? (
        <p>{tr('Hai superato tutti i livelli del programma. Tieni vivo il repertorio e scegli brani nuovi dalla libreria.')}</p>
      ) : (
        <>
          <div className="level-bar" role="img" aria-label={tr('Programma del livello: {0}%', Math.round(current.ratio * 100))}>
            <span style={{ width: `${Math.round(current.ratio * 100)}%` }} />
          </div>
          {text && next && (
            <p>
              {tr('Ti manca:')} <b>{text.title}</b> <span className="muted">· {text.detail}</span>
            </p>
          )}
        </>
      )}
      <div className="row">
        {!all && next && (
          <button type="button" className="btn" onClick={() => navigate(itemRoute(next, current))}>
            {tr('Continua da qui')}
          </button>
        )}
        <button type="button" className="btn ghost" onClick={onOpen}>
          {tr('Vedi il programma')}
        </button>
      </div>
    </section>
  );
}
