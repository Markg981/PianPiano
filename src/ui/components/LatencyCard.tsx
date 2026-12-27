import { useEffect, useRef, useState } from 'react';
import { estimateLatency, LATENCY_CONFIG, type LatencyOutcome, type LatencyPath } from '../../engine/latency';
import { useDemoKeys } from './useDemoKeys';
import { useMicHints } from '../useMicHints';
import { useApp } from '../state';
import { tr } from '../../i18n';

const PATHS: Record<LatencyPath, string> = {
  midi: tr('tastiera collegata con il cavo'),
  mic: tr('microfono'),
  screen: tr('tasti sullo schermo o del computer'),
};

/**
 * Taratura del ritardo: si suona un tasto a ogni clic e l'app misura di quanto le note arrivano
 * dopo. Serve soprattutto con cuffie o casse Bluetooth.
 */
export function LatencyCard() {
  const { hub, synth, latency, latencyPath, updateLatency, micSettings, hears } = useApp();
  const [running, setRunning] = useState(false);
  const [taps, setTaps] = useState(0);
  const [outcome, setOutcome] = useState<LatencyOutcome | null>(null);
  const clicks = useRef<number[]>([]);
  const heard = useRef<number[]>([]);
  useDemoKeys(hub, 60, 48, 84);
  useMicHints(running ? { midis: [], any: true } : null);

  useEffect(() => {
    if (!running) return;
    const off = hub.onNote((e) => {
      if (e.type !== 'noteOn') return;
      heard.current.push(e.timeMs);
      setTaps(heard.current.filter((t) => t > (clicks.current[0] ?? Infinity) - 300).length);
    });
    const beat = 60000 / LATENCY_CONFIG.bpm;
    const ctx = synth.ensure();
    const total = LATENCY_CONFIG.leadIn + LATENCY_CONFIG.clicks;
    if (!ctx) {
      off();
      setRunning(false);
      return;
    }
    // I clic si mettono in coda poco alla volta: così «Ferma» li ferma davvero.
    const t0 = performance.now() + 500;
    const base = ctx.currentTime + 0.5;
    clicks.current = Array.from({ length: LATENCY_CONFIG.clicks }, (_, i) => t0 + (LATENCY_CONFIG.leadIn + i) * beat);
    heard.current = [];
    let queued = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      while (queued < total && t0 + queued * beat < now + 250) {
        synth.click(base + (queued * beat) / 1000, queued % 4 === 0);
        queued++;
      }
      if (now > t0 + (total - 1) * beat + LATENCY_CONFIG.latestMs + 300) {
        setOutcome(estimateLatency(clicks.current, heard.current));
        setRunning(false);
      }
    }, 40);
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [running, hub, synth]);

  const current = latency[latencyPath];
  const start = () => {
    setOutcome(null);
    setTaps(0);
    setRunning(true);
  };

  return (
    <section className="card" aria-labelledby="ins-latency">
      <h2 id="ins-latency">{tr('Taratura del ritardo')}</h2>
      <p>
        {tr('Se in «A tempo» risulti sempre in ritardo anche quando suoni sul clic, il ritardo è di cuffie, casse o ingresso, non tuo: succede soprattutto con il Bluetooth. Misuriamolo: ascolta quattro clic, poi suona un tasto qualsiasi a ogni clic, per dodici volte.')}
      </p>
      <p className="small muted">
        {tr('Adesso suoni con: {0}.', PATHS[latencyPath])}{' '}
        {current === undefined ? tr('Nessuna correzione impostata.') : current === 0 ? tr('Misurato: nessuna correzione necessaria.') : tr('Correzione attiva: {0} ms.', current)}
        {latencyPath === 'mic' && !micSettings.headphones ? ` ${tr('Con il microfono usa le cuffie: altrimenti il clic copre le note.')}` : ''}
      </p>
      <div className="row">
        <button type="button" className={running ? 'btn' : 'btn primary'} onClick={() => (running ? setRunning(false) : start())}>
          {running ? tr('Ferma') : tr('Misura il ritardo')}
        </button>
        {current !== undefined && !running && (
          <button type="button" className="btn ghost" onClick={() => void updateLatency(latencyPath, null)}>
            {tr('Togli la correzione')}
          </button>
        )}
        {running && !hears && (
          <button type="button" className="btn tap-pad" onPointerDown={() => hub.demoNoteOn(60)} onPointerUp={() => hub.demoNoteOff(60)} onPointerLeave={() => hub.demoNoteOff(60)}>
            {tr('Tocca qui a ogni clic')}
          </button>
        )}
        <span role="status" aria-live="polite">
          {running ? tr('Note sentite: {0} di {1}', Math.min(taps, LATENCY_CONFIG.clicks), LATENCY_CONFIG.clicks) : ''}
        </span>
      </div>
      {outcome && (
        <div className={`banner ${outcome.ok ? 'ok' : 'warn'}`} role="status">
          {outcome.ok ? (
            <>
              <p>
                {outcome.ms === 0
                  ? tr('Le tue note arrivano sul clic: non serve nessuna correzione.')
                  : outcome.ms > 0
                    ? tr('Le note arrivano in media {0} ms dopo il clic.', outcome.ms)
                    : tr('Le note arrivano in media {0} ms prima del clic.', -outcome.ms)}
              </p>
              {current !== outcome.ms && (
                <button type="button" className="btn small" onClick={() => void updateLatency(latencyPath, outcome.ms)}>
                  {outcome.ms === 0 ? tr('Salva il risultato') : tr('Usa questa correzione')}
                </button>
              )}
            </>
          ) : (
            <p>
              {outcome.reason === 'few'
                ? tr('Ho sentito solo {0} note sui clic: ne servono almeno {1}. Riprova suonando una nota per ogni clic.', outcome.used, LATENCY_CONFIG.minTaps)
                : tr('Le note sono troppo irregolari per una misura affidabile. Riprova con calma, un tocco leggero per ogni clic.')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
