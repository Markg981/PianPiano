import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { midiNameWithOctave } from '../../music/pitch';
import { useApp } from '../state';
import { localeInfo, tr } from '../../i18n';
import { rich } from '../../i18n/rich';

/** Barra del livello: si aggiorna da sola a ogni fotogramma, senza ridisegnare il resto. */
function Level() {
  const { micManager } = useApp();
  const bar = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    const frame = () => {
      // Da −60 dB (silenzio) a 0 dB (pieno): l'orecchio sente così, e così si legge meglio.
      const level = micManager.level;
      const wanted = level > 0 ? Math.max(0, Math.min(1, 1 + (20 * Math.log10(level)) / 60)) : 0;
      // Sale subito, scende piano: un colpo breve resta visibile.
      shown = wanted > shown ? wanted : shown * 0.9 + wanted * 0.1;
      if (bar.current) bar.current.style.width = `${Math.round(shown * 100)}%`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [micManager]);
  return (
    <span className="mic-level" role="img" aria-label={tr('Livello del suono che arriva dal microfono')}>
      <span ref={bar} />
    </span>
  );
}

/**
 * «Con il microfono»: accensione, stato, scelta del microfono, prova («Suona una nota») e
 * regolazioni. L'audio viene analizzato qui, nel dispositivo: non è registrato né inviato.
 */
export function MicPanel() {
  const { micManager, mic, micSettings, updateMic, midi, hub, profile } = useApp();
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const naming = profile?.naming ?? localeInfo().naming;
  // La prova mostra solo le note arrivate da quando il pannello è aperto.
  const [countAtOpen] = useState(() => hub.getSnapshot().noteOnCount);
  const last = input.noteOnCount > countAtOpen && input.lastNoteOn?.source === 'mic' ? input.lastNoteOn : null;
  const [tuning, setTuning] = useState(() => Math.round(micManager.tuning));
  useEffect(() => micManager.onTuning(setTuning), [micManager]);
  useEffect(() => {
    if (mic.listening) void micManager.refreshDevices();
  }, [mic.listening, micManager]);

  if (mic.status === 'unsupported') {
    return (
      <div className="banner warn" role="status">
        <p>
          <strong>{tr('Questo browser non lascia usare il microfono all’app.')}</strong>{' '}
          {tr('Serve un browser recente e una pagina aperta in modo sicuro (https oppure localhost).')}
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <p>
        {tr('L’app ascolta lo strumento e riconosce le note che suoni: va bene per un pianoforte acustico o per una tastiera senza uscita MIDI.')}{' '}
        <span className="muted">{tr('Il suono viene analizzato su questo dispositivo: non è registrato e non viene inviato a nessuno.')}</span>
      </p>

      {midi.connected && (
        <div className="banner info" role="status">
          <p>
            {tr('È collegata una tastiera con il cavo ({0}): l’app usa quella, che è più precisa. Il microfono si accende da solo quando la scolleghi.', midi.selectedName ?? tr('ingresso MIDI'))}
          </p>
        </div>
      )}

      {mic.status === 'requesting' && <p role="status">{tr('In attesa del permesso del browser…')}</p>}

      {mic.status === 'denied' && (
        <div className="banner warn" role="status">
          <p>
            <strong>{tr('Permesso del microfono negato.')}</strong>{' '}
            {tr('Per riprovare, consenti il microfono nelle impostazioni del sito (icona accanto all’indirizzo della pagina) e premi «Riprova».')}
          </p>
        </div>
      )}

      {mic.status === 'error' && (
        <div className="banner error" role="alert">
          <p>
            <strong>
              {mic.problem === 'no-device'
                ? tr('Nessun microfono trovato.')
                : mic.problem === 'busy'
                  ? tr('Il microfono è occupato.')
                  : mic.problem === 'lost'
                    ? tr('Il microfono si è scollegato.')
                    : tr('Non riesco ad ascoltare dal microfono.')}
            </strong>{' '}
            {mic.problem === 'no-device'
              ? tr('Collega un microfono, oppure controlla che non sia disattivato nelle impostazioni del computer.')
              : mic.problem === 'busy'
                ? tr('Chiudi gli altri programmi che lo stanno usando (videochiamate, registratori) e riprova.')
                : mic.problem === 'lost'
                  ? tr('Ricollegalo e premi «Riprova».')
                  : mic.problem === 'no-audio'
                    ? tr('Questo browser non ha un’uscita audio che l’app possa usare.')
                    : (mic.errorMessage ?? tr('Errore sconosciuto.'))}
          </p>
        </div>
      )}

      {!midi.connected && (
        <div className="row">
          {!mic.listening && (
            <button type="button" className="btn primary" disabled={mic.status === 'requesting'} onClick={() => void micManager.start()}>
              {mic.status === 'off' ? tr('Accendi il microfono') : tr('Riprova')}
            </button>
          )}
          <span className={mic.listening ? 'badge ok' : 'badge'} role="status">
            {mic.listening ? (mic.deviceLabel ? tr('In ascolto: {0}', mic.deviceLabel) : tr('In ascolto')) : tr('Microfono spento')}
          </span>
        </div>
      )}

      {mic.listening && mic.waiting && (
        <p className="banner info" role="status">
          {tr('Il microfono è pronto: tocca lo schermo o premi un tasto del computer per far partire l’ascolto.')}
        </p>
      )}

      {mic.listening && (
        <>
          {mic.devices.length > 1 && (
            <label className="field">
              <span>{tr('Microfono')}</span>
              <select className="inline" value={mic.deviceId ?? ''} onChange={(e) => void updateMic({ deviceId: e.target.value || null })}>
                {mic.devices.map((d, i) => (
                  <option key={d.id || i} value={d.id}>
                    {d.label || tr('Microfono {0}', i + 1)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="midi-test" aria-live="polite">
            <Level />{' '}
            {last ? (
              rich('Ho sentito: {0}', <b>{midiNameWithOctave(last.midi, naming)}</b>)
            ) : (
              <>{tr('Suona una nota: la barra si muove e qui compare la nota che l’app ha sentito.')}</>
            )}
          </div>

          <label className="row">
            <span>{tr('Sensibilità')}</span>
            <input type="range" min={0} max={1} step={0.05} value={micSettings.sensitivity} onChange={(e) => void updateMic({ sensitivity: Number(e.target.value) })} />
            <span className="tempo">{Math.round(micSettings.sensitivity * 100)}%</span>
          </label>
          <p className="small muted">
            {tr('Se l’app non sente le note suonate piano, aumentala. Se sente note che non hai suonato, abbassala.')}
          </p>

          <label className="check">
            <input type="checkbox" checked={micSettings.headphones} onChange={(e) => void updateMic({ headphones: e.target.checked })} />
            {tr('Ascolto l’app in cuffia')}
          </label>
          <p className="small muted">
            {micSettings.headphones
              ? tr('In cuffia il microfono sente solo il tuo strumento: puoi usare anche la base musicale.')
              : tr('Con gli altoparlanti l’app smette di ascoltare mentre è lei a suonare o a parlare (esempi, tasti sullo schermo, voce), e la base musicale resta spenta.')}
          </p>

          {Math.abs(tuning) >= 5 && (
            <p className="small">
              {tuning < 0
                ? tr('Il tuo strumento risulta accordato un po’ sotto il La a 440 Hz ({0} centesimi di semitono): l’app ne tiene conto.', Math.abs(tuning))
                : tr('Il tuo strumento risulta accordato un po’ sopra il La a 440 Hz ({0} centesimi di semitono): l’app ne tiene conto.', tuning)}{' '}
              <button type="button" className="btn small ghost" onClick={() => micManager.resetTuning()}>
                {tr('Riparti dall’accordatura normale')}
              </button>
            </p>
          )}
        </>
      )}

      <details>
        <summary>{tr('Per farsi sentire bene')}</summary>
        <ul className="small">
          <li>{tr('Metti il dispositivo vicino allo strumento, con il microfono libero; non appoggiarlo sopra la tastiera.')}</li>
          <li>{tr('Serve una stanza tranquilla: voci, televisione e altri strumenti possono essere scambiati per note.')}</li>
          <li>{tr('Quando l’app sa quale nota aspetta (lezioni, brani, giochi) la riconosce quasi sempre e in circa un decimo di secondo. Una nota sbagliata viene mostrata un attimo dopo, e non sempre.')}</li>
          <li>{tr('Due note uguali a un’ottava di distanza, suonate insieme, per il microfono sono una sola.')}</li>
          <li>{tr('La forza del tocco e il pedale dal microfono non si misurano: per quelli serve il cavo.')}</li>
        </ul>
      </details>
    </div>
  );
}
