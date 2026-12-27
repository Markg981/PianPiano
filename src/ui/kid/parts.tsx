import { useEffect, useRef, type ReactNode } from 'react';
import { useApp } from '../state';
import { Nomo, type NomoMood } from './Nomo';
import { useVoice } from './voice';
import { plural, tr } from '../../i18n';

/**
 * Chiave di violino a pennello, un tratto solo. Nel suo riquadro (40 × 98) le cinque linee
 * del rigo stanno a y = 26, 38, 50, 62, 74: il ricciolo gira attorno alla linea del Sol.
 */
export const CLEF_PATH =
  'M12 88C12 96 24 96 24 84L18 28C16 14 19 6 24 2C30 8 30 22 22 31C13 41 4 47 4 59C4 70 13 77 23 76C33 75 38 66 35 58C32 50 23 48 18 53C14 57 15 63 20 66';

export function ClefShape() {
  return (
    <>
      <path d={CLEF_PATH} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13" cy="87" r="3.4" fill="currentColor" />
    </>
  );
}

export function Clef({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 98" aria-hidden="true" focusable="false">
      <ClefShape />
    </svg>
  );
}

export function Speaker() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d="M4 9.5v5h4l5 4.5V5L8 9.5z" fill="currentColor" />
      <path d="M16.5 8.5q3 3.5 0 7M19 5.5q6 6.5 0 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Nomo che parla: la frase è grande, viene detta ad alta voce e si può far ripetere. */
export function Bubble({ text, mood = 'idle', small, children }: { text: string; mood?: NomoMood; small?: boolean; children?: ReactNode }) {
  const again = useVoice(text);
  return (
    <div className={`kid-bubble${small ? ' small' : ''}`}>
      <Nomo mood={mood} size={small ? 84 : 112} />
      <div className="kid-say">
        <p role="status">{text}</p>
        <div className="row">
          {children}
          <button type="button" className="kid-again" onClick={again}>
            <Speaker /> {tr('Ridimmelo')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Tasti premuti, dalla tastiera vera o dallo schermo. */
export function useNoteOn(handler: (midi: number, timeMs: number) => void): void {
  const { hub } = useApp();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => hub.onNote((e) => e.type === 'noteOn' && ref.current(e.midi, e.timeMs)), [hub]);
}

export function Stars({ count, of = 3, className }: { count: number; of?: number; className?: string }) {
  return (
    <span className={`kid-starrow${className ? ` ${className}` : ''}`} role="img" aria-label={tr('{0} su {1}', plural(count, tr('stella'), tr('stelle')), of)}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < count ? 'on' : undefined}>
          ★
        </i>
      ))}
    </span>
  );
}
