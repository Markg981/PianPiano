import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { cursorIndexForBeat, cursorMoves, firstVisits } from '../../score/cursor';
import { tr } from '../../i18n';

/**
 * Spartito interattivo disegnato da OpenSheetMusicDisplay a partire dal MusicXML
 * ri-serializzato dal modello normalizzato: così spartito, tasti e valutazione leggono
 * la stessa versione del brano (anche dopo una trasposizione).
 *
 * Il cursore segue `beat` (posizione in quarti dall'inizio dello spartito scritto). Le posizioni del cursore
 * ("fermate") vengono raccolte una volta dopo il disegno e la posizione musicale viene
 * tradotta in indice con `cursorIndexForBeat`. Lo scorrimento avviene solo quando il
 * cursore esce dall'area visibile, mai a ogni nota.
 */

interface Props {
  xml: string;
  beat: number;
  showFingering: boolean;
  zoom: number;
  /** Riga che spiega i numeri sullo spartito. Nel viaggio dei bambini non serve. */
  legend?: boolean;
}

type Status = 'loading' | 'ready' | 'error';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function ScoreView({ xml, beat, showFingering, zoom, legend = true }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const osmdRef = useRef<OpenSheetMusicDisplay | null>(null);
  const stopsRef = useRef<number[]>([]);
  /** Passo del cursore per ogni fermata (con i ritornelli non coincide con la sua posizione). */
  const stepsRef = useRef<number[]>([]);
  const indexRef = useRef(0);
  const beatRef = useRef(beat);
  const zoomRef = useRef(zoom);
  const [status, setStatus] = useState<Status>('loading');
  const [errorText, setErrorText] = useState('');

  const ensureVisible = useCallback(() => {
    const osmd = osmdRef.current;
    const box = scrollRef.current;
    if (!osmd || !box) return;
    const el = osmd.cursor?.cursorElement;
    if (!el) return;
    const c = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (c.height === 0) return;
    const margin = 24;
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (c.top < b.top + margin || c.bottom > b.bottom - margin) {
      box.scrollTo({ top: Math.max(0, box.scrollTop + (c.top - b.top) - margin), behavior });
    }
    if (c.left < b.left + margin || c.right > b.right - margin) {
      box.scrollTo({ left: Math.max(0, box.scrollLeft + (c.left - b.left) - margin), behavior });
    }
  }, []);

  const moveTo = useCallback(
    (target: number) => {
      const osmd = osmdRef.current;
      if (!osmd) return;
      const cursor = osmd.cursor;
      if (!cursor) return;
      const stops = stopsRef.current;
      if (stops.length === 0) return;
      const targetIndex = stepsRef.current[cursorIndexForBeat(stops, target)] ?? 0;
      const { reset, steps } = cursorMoves(indexRef.current, targetIndex);
      if (reset || steps > 1) {
        cursor.hide();
        if (reset) cursor.reset();
        for (let i = 0; i < steps; i++) cursor.next();
        cursor.show();
      } else if (steps === 1) {
        cursor.next();
      }
      indexRef.current = targetIndex;
      ensureVisible();
    },
    [ensureVisible],
  );

  /** Dopo ogni disegno i cursori vengono ricreati: va riportato al punto corrente. */
  const place = useCallback(() => {
    const osmd = osmdRef.current;
    if (!osmd) return;
    const cursor = osmd.cursor;
    if (!cursor) return;
    cursor.reset();
    indexRef.current = 0;
    cursor.show();
    moveTo(beatRef.current);
  }, [moveTo]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    setStatus('loading');
    setErrorText('');
    host.innerHTML = '';

    (async () => {
      try {
        const mod = await import('opensheetmusicdisplay');
        if (cancelled) return;
        const osmd = new mod.OpenSheetMusicDisplay(host, {
          autoResize: false,
          followCursor: false,
          drawTitle: false,
          drawSubtitle: false,
          drawPartNames: false,
          drawComposer: false,
          drawLyricist: false,
          drawCredits: false,
          drawFingerings: showFingering,
          // Le travature le scrive il serializzatore, battito per battito (terzine e tempi in ottavi compresi).
          autoBeam: false,
          // Ogni battuta è numerata: i consigli dell'app parlano di «battute 3–4».
          measureNumberInterval: 1,
          cursorsOptions: [{ type: 0, color: '#1f5fbf', alpha: 0.35, follow: false }],
        });
        await osmd.load(xml);
        if (cancelled) return;
        osmd.zoom = zoomRef.current;
        osmd.render();

        // Fermate del cursore, raccolte a cursore nascosto: posizione scritta (in quarti) di ogni passo.
        const times: number[] = [];
        const cursor = osmd.cursor;
        cursor.reset();
        let guard = 0;
        while (!cursor.iterator.EndReached && guard++ < 40000) {
          times.push(cursor.iterator.currentTimeStamp.RealValue * 4);
          cursor.next();
        }
        const visits = firstVisits(times);
        stopsRef.current = visits.stops;
        stepsRef.current = visits.steps;
        osmdRef.current = osmd;
        place();
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setErrorText(err instanceof Error ? err.message : String(err));
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      osmdRef.current = null;
      stopsRef.current = [];
      stepsRef.current = [];
      host.innerHTML = '';
    };
  }, [xml, showFingering, place]);

  // Ridisegna quando cambia la larghezza disponibile (non a ogni variazione d'altezza).
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    let lastWidth = host.clientWidth;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      const w = host.clientWidth;
      if (Math.abs(w - lastWidth) < 2) return;
      lastWidth = w;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const osmd = osmdRef.current;
        if (!osmd) return;
        try {
          osmd.render();
          place();
        } catch {
          /* il prossimo disegno riproverà */
        }
      }, 150);
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [place]);

  useEffect(() => {
    zoomRef.current = zoom;
    const osmd = osmdRef.current;
    if (!osmd || osmd.zoom === zoom) return;
    osmd.zoom = zoom;
    try {
      osmd.render();
      place();
    } catch {
      /* ignorato: lo spartito resta al disegno precedente */
    }
  }, [zoom, place]);

  useEffect(() => {
    beatRef.current = beat;
    if (status === 'ready') moveTo(beat);
  }, [beat, status, moveTo]);

  return (
    <div className="score-wrap">
      <div className="score-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={tr('Spartito')}>
        {status === 'loading' && <p className="score-status">{tr('Preparo lo spartito…')}</p>}
        {status === 'error' && (
          <p className="score-status" role="alert">{tr('Non riesco a disegnare lo spartito ({0}). Puoi continuare con la guida sui tasti.', errorText)}</p>
        )}
        <div className="score-host" ref={hostRef} aria-hidden={status !== 'ready'} />
      </div>
      {status === 'ready' && legend && (
        <p className="score-note">
          <span className="score-note-measure">3</span> {tr('corsivo sopra la stanghetta = numero di battuta')}
          {showFingering && (
            <>
              {' · '}
              <span className="score-note-finger">3</span> {tr('grassetto vicino alla nota = dito consigliato')}
            </>
          )}
        </p>
      )}
    </div>
  );
}
