import { useEffect, useState, useSyncExternalStore } from 'react';
import { buildFrame, defaultCalibration, parseLedUrl } from '../../leds/frame';
import type { LedSettings } from '../../leds/frame';
import { midiNameWithOctave } from '../../music/pitch';
import { useApp } from '../state';
import { LedStripPreview } from './LedStripPreview';
import { localeInfo, num, tr } from '../../i18n';

const STATUS_TEXT = { off: tr('Spenta'), connecting: tr('Collegamento…'), connected: tr('✓ Raspberry collegato'), error: tr('Non collegata') } as const;

/** Da una pagina https il collegamento alla rete di casa passa da un permesso del browser. */
const ONLINE = typeof location !== 'undefined' && location.protocol === 'https:';

export function LedSettingsCard() {
  const { leds, ledClient, updateLeds, range, profile, navigate } = useApp();
  const state = useSyncExternalStore(ledClient.subscribe, ledClient.getState);
  const [address, setAddress] = useState(leds.url);
  const [code, setCode] = useState(leds.code ?? '');
  const [badUrl, setBadUrl] = useState(false);
  const [testKey, setTestKey] = useState<number | null>(null);
  const naming = profile?.naming ?? localeInfo().naming;

  useEffect(() => setAddress(leds.url), [leds.url]);
  useEffect(() => setCode(leds.code ?? ''), [leds.code]);

  // Il tasto di prova resta acceso mentre si corregge la calibrazione.
  useEffect(() => {
    if (!leds.enabled || testKey === null) {
      ledClient.clear();
      return;
    }
    ledClient.show(buildFrame({ expected: new Map([[testKey, { hand: 'R' }]]) }, range, leds));
  }, [testKey, leds, range, ledClient]);
  useEffect(() => () => ledClient.clear(), [ledClient]);

  const change = (patch: Partial<LedSettings>) => void updateLeds(patch);
  const saveAddress = () => {
    const url = parseLedUrl(address);
    setBadUrl(url === null);
    if (!url) return;
    setAddress(url);
    const secret = code.trim();
    if (url === leds.url && secret === (leds.code ?? '')) ledClient.reconnect();
    else change({ url, code: secret });
  };

  const stepper = (label: string, midi: number, field: 'lowLed' | 'highLed') => (
    <div className="row">
      <button type="button" className="btn small" aria-pressed={testKey === midi} onClick={() => setTestKey(testKey === midi ? null : midi)}>
        {testKey === midi ? tr('Spegni {0}', midiNameWithOctave(midi, naming)) : tr('Accendi {0}', midiNameWithOctave(midi, naming))}
      </button>
      <span className="small">{label}</span>
      <button type="button" className="btn small" aria-label={tr('{0}: sposta di mezzo LED indietro', label)} onClick={() => change({ [field]: Math.max(0, leds[field] - 0.5) })}>
        −
      </button>
      <span className="tempo">{tr('LED {0}', num(leds[field]))}</span>
      <button
        type="button"
        className="btn small"
        aria-label={tr('{0}: sposta di mezzo LED avanti', label)}
        onClick={() => change({ [field]: Math.min(leds.ledCount - 1, leds[field] + 0.5) })}
      >
        +
      </button>
    </div>
  );

  return (
    <section className="card" aria-labelledby="set-leds">
      <h2 id="set-leds">{tr('Striscia LED sopra i tasti')}</h2>
      <label className="choice">
        <input type="checkbox" checked={leds.enabled} onChange={(e) => change({ enabled: e.target.checked })} />
        <span>
          <b>{tr('Usa la striscia LED durante la pratica')}</b>
          <br />
          <span className="small muted">
            {tr('Si accende il LED sopra il tasto da premere: blu per la mano destra, arancio per la sinistra, rosso se sbagli.')}
          </span>
        </span>
      </label>

      {leds.enabled && (
        <div className="stack">
          <p>
            {tr('C’è un percorso di lezioni fatto per la striscia.')}{' '}
            <button type="button" className="btn small" onClick={() => navigate({ name: 'train', tab: 'lights' })}>{tr('Apri il percorso')}</button>
          </p>
          <label className="choice">
            <input type="checkbox" checked={leds.preview} onChange={(e) => change({ preview: e.target.checked })} />
            <span>
              {tr('Mostra la striscia anche sullo schermo')}
              <br />
              <span className="small muted">{tr('Utile per provare tutto prima di montare quella vera.')}</span>
            </span>
          </label>

          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              saveAddress();
            }}
          >
            <label>
              {tr('Indirizzo del Raspberry')}{' '}
              <input className="inline" type="text" value={address} spellCheck={false} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label>
              {tr('Codice')}{' '}
              <input
                className="inline led-code"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={32}
                value={code}
                spellCheck={false}
                aria-describedby="led-code-note"
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button type="submit" className="btn small">
              {tr('Collega')}
            </button>
            <span role="status" className={`badge ${state.status === 'connected' ? 'ok' : state.status === 'error' ? 'warn' : ''}`}>
              {STATUS_TEXT[state.status]}
            </span>
          </form>
          <p id="led-code-note" className="small muted">
            {tr('Il codice è quello che il Raspberry mostra alla fine dell’installazione: senza, nessun altro dispositivo della rete di casa può comandare la striscia. Lascialo vuoto solo se hai avviato il servizio senza codice.')}
          </p>
          {ONLINE && state.status !== 'connected' && (
            <p className="small muted">
              {tr('Stai usando la versione online: il browser può chiederti il permesso di raggiungere i dispositivi della rete di casa, e va concesso. Funziona con Chrome ed Edge recenti; con gli altri browser apri l’app dal computer, da localhost. Il Raspberry deve avere autorizzato questa pagina: {0}', location.origin)}
            </p>
          )}
          {badUrl && <p className="small">{tr('Indirizzo non valido. Esempio: pianpiano.local oppure 192.168.1.40')}</p>}
          {state.message && <p className="small muted">{state.message}</p>}

          <label className="row">
            <span>{tr('Luminosità')}</span>
            <input type="range" min={5} max={100} step={5} value={leds.brightness} onChange={(e) => change({ brightness: Number(e.target.value) })} />
            <span className="tempo">{leds.brightness}%</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={leds.showNext} onChange={(e) => change({ showNext: e.target.checked })} />
            {tr('Luce tenue sulla nota successiva')}
          </label>

          <h3>{tr('Allinea la striscia ai tasti')}</h3>
          <p className="small muted">
            {tr('Accendi un tasto alla volta e sposta la luce finché cade al centro del tasto. Bastano i due estremi: gli altri si calcolano da soli.')}
          </p>
          {stepper(tr('Tasto più grave'), range.lowest, 'lowLed')}
          {stepper(tr('Tasto più acuto'), range.highest, 'highLed')}
          <div className="row">
            <button type="button" className="btn small" aria-pressed={testKey === 60} onClick={() => setTestKey(testKey === 60 ? null : 60)}>
              {testKey === 60 ? tr('Spegni {0}', midiNameWithOctave(60, naming)) : tr('Controlla con {0}', midiNameWithOctave(60, naming))}
            </button>
            <button
              type="button"
              className="btn small"
              onClick={() => change({ lowLed: leds.ledCount - 1 - leds.lowLed, highLed: leds.ledCount - 1 - leds.highLed })}
            >
              {tr('La striscia parte da destra: inverti')}
            </button>
            <button type="button" className="btn small ghost" onClick={() => change({ ledCount: 144, ...defaultCalibration(range) })}>
              {tr('Ripristina')}
            </button>
            <label>
              {tr('LED totali')}{' '}
              <input
                className="inline"
                type="number"
                min={10}
                max={300}
                value={leds.ledCount}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (n >= 10 && n <= 300) change({ ledCount: n });
                }}
              />
            </label>
          </div>
          {leds.preview && <LedStripPreview frame={state.frame} count={leds.ledCount} />}
        </div>
      )}
    </section>
  );
}
