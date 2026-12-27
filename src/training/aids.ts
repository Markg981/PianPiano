import { isStable } from '../adaptive/rules';
import type { AttemptResult } from '../engine/types';
import { tr } from '../i18n';

/** Aiuti che spariscono: seguire le luci non è ancora saper suonare. */
export type AidLevel = 0 | 1 | 2 | 3;

export const AIDS: Array<{ level: AidLevel; label: string; hint: string }> = [
  { level: 0, label: tr('Tutti'), hint: tr('Mani, tasti colorati, luci e spartito.') },
  { level: 1, label: tr('Tasti'), hint: tr('Tasti colorati, luci e spartito, senza mani.') },
  { level: 2, label: tr('Pochi'), hint: tr('Spartito. Restano le luci LED; senza striscia, il tasto si colora solo se ti fermi.') },
  { level: 3, label: tr('Nessuno'), hint: tr('Solo lo spartito.') },
];

/** Secondi di esitazione dopo i quali, con pochi aiuti e senza LED, il tasto si mostra. */
export const HINT_AFTER_MS = 3000;

export interface AidView {
  hands: boolean;
  highlight: boolean;
  leds: boolean;
  hintWhenStuck: boolean;
  keyboard: boolean;
}
export function aidView(level: AidLevel, hasLeds: boolean): AidView {
  return { hands: level === 0, highlight: level <= 1, leds: level <= 2, hintWhenStuck: level === 2 && !hasLeds, keyboard: level < 3 };
}

/** Livello da proporre dopo gli ultimi tentativi (dal più recente), se conviene cambiarlo. */
export function nextAid(attempts: AttemptResult[]): { level: AidLevel; reason: string } | null {
  const last = attempts[0];
  if (!last || last.aid === undefined) return null;
  const same = attempts.filter((a) => a.aid !== undefined).slice(0, 2);
  if (last.aid < 3 && same.length === 2 && same.every((a) => a.aid === last.aid && a.hands === last.hands && isStable(a))) {
    return { level: (last.aid + 1) as AidLevel, reason: tr('Due esecuzioni sicure di fila: con meno aiuti impari a leggere e a ricordare, non a seguire i colori.') };
  }
  if (last.aid > 0 && last.expectedNotes > 0 && last.wrongNotes / last.expectedNotes > 0.4) {
    return { level: (last.aid - 1) as AidLevel, reason: tr('Ci sono stati parecchi errori: riprendi un aiuto, lo toglierai più avanti.') };
  }
  return null;
}
