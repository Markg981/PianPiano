import { useEffect, useRef, useState } from 'react';
import { DEMO_OCTAVE_DOWN, DEMO_OCTAVE_UP, demoMidiForCode, shiftDemoBase } from '../../midi/demo';
import type { NoteInputHub } from '../../midi/input';

function isTextEntry(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'submit', 'range'].includes(type);
  }
  return false;
}

/**
 * Modalità demo con i tasti del computer: A S D F G H J K = tasti bianchi da un Do,
 * W E T Y U = tasti neri, Z / X = ottava giù / su. Gli eventi entrano nello stesso
 * `NoteInputHub` della tastiera MIDI, marcati come "demo".
 * Restituisce il Do di partenza corrente, per mostrare le lettere sui tasti.
 */
export function useDemoKeys(hub: NoteInputHub, initialBase: number, lowest: number, highest: number, enabled = true): number {
  const [base, setBase] = useState(initialBase);
  const baseRef = useRef(base);
  baseRef.current = base;

  useEffect(() => {
    setBase(initialBase);
  }, [initialBase]);

  useEffect(() => {
    if (!enabled) return;
    const down = new Map<string, number>();
    const releaseAll = () => {
      for (const midi of down.values()) hub.demoNoteOff(midi);
      down.clear();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTextEntry(e.target)) return;
      if (e.code === DEMO_OCTAVE_DOWN) {
        setBase((b) => shiftDemoBase(b, -1, lowest, highest));
        return;
      }
      if (e.code === DEMO_OCTAVE_UP) {
        setBase((b) => shiftDemoBase(b, 1, lowest, highest));
        return;
      }
      const midi = demoMidiForCode(e.code, baseRef.current);
      if (midi === null) return;
      e.preventDefault();
      if (down.has(e.code)) return;
      down.set(e.code, midi);
      hub.demoNoteOn(midi);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const midi = down.get(e.code);
      if (midi === undefined) return;
      down.delete(e.code);
      hub.demoNoteOff(midi);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      releaseAll();
    };
  }, [hub, enabled, lowest, highest]);

  return base;
}
