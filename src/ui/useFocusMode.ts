import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

interface LockableOrientation {
  lock?: (o: 'landscape') => Promise<void>;
  unlock?: () => void;
}
const orientation = () => (typeof screen === 'undefined' ? undefined : (screen.orientation as unknown as LockableOrientation | undefined));

const SHORT = '(max-height: 520px)';
/** Schermo basso: un telefono tenuto di traverso. */
export function useShortScreen(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = window.matchMedia?.(SHORT);
      m?.addEventListener('change', fn);
      return () => m?.removeEventListener('change', fn);
    },
    () => window.matchMedia?.(SHORT).matches ?? false,
  );
}

/**
 * Schermo intero per suonare: il lettore copre tutta la pagina e, dove il browser lo permette,
 * anche le sue barre; sul telefono si mette di traverso. Dove il vero schermo intero non esiste
 * (iPhone) resta la copertura della pagina.
 */
export function useFocusMode(ref: RefObject<HTMLElement | null>): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const onChange = () => {
      if (!document.fullscreenElement) setOn(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOn(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = before;
      orientation()?.unlock?.();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [on]);
  const toggle = useCallback(() => {
    if (!on) {
      const small = Math.min(window.innerWidth, window.innerHeight) < 600;
      void ref.current
        ?.requestFullscreen?.()
        .then(() => (small ? orientation()?.lock?.('landscape') : undefined))
        .catch(() => undefined);
    }
    setOn(!on);
  }, [on, ref]);
  return [on, toggle];
}
