import { localDay } from './daily';

/**
 * Il ritmo della settimana: quanti giorni si vuole suonare e quanti se ne sono suonati. Niente
 * serie da non spezzare: ogni settimana ricomincia da capo e un giorno saltato non toglie nulla.
 */
export const WEEK_GOALS = [2, 3, 4, 5, 6, 7] as const;
export const DEFAULT_WEEK_GOAL = 4;

export interface WeekDay {
  day: string;
  at: Date;
  played: boolean;
  today: boolean;
  future: boolean;
}
export interface Week {
  days: WeekDay[];
  played: number;
}

/** Le ultime `count` settimane, dalla più vecchia; l'ultima è quella in corso. `firstDay`: 1 = lunedì … 7 = domenica. */
export function weeks(playedDays: Iterable<string>, now: number, count: number, firstDay = 1): Week[] {
  const played = new Set(playedDays);
  const today = new Date(now);
  const weekday = today.getDay() === 0 ? 7 : today.getDay();
  const back = (weekday - firstDay + 7) % 7;
  const out: Week[] = [];
  for (let w = count - 1; w >= 0; w--) {
    const days = Array.from({ length: 7 }, (_, i): WeekDay => {
      // Mezzogiorno: con l'ora legale un giorno può durare 23 o 25 ore.
      const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back - w * 7 + i, 12);
      const day = localDay(at.getTime());
      return { day, at, played: played.has(day), today: w === 0 && i === back, future: w === 0 && i > back };
    });
    out.push({ days, played: days.filter((d) => d.played).length });
  }
  return out;
}
