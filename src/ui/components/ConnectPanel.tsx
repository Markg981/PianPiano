import { useState, useSyncExternalStore } from 'react';
import { midiNameWithOctave } from '../../music/pitch';
import { useApp } from '../state';
import { localeInfo, tr } from '../../i18n';
import { rich } from '../../i18n/rich';
import { MicPanel } from './MicPanel';

/**
 * Come l'app sente lo strumento: con il cavo (Web MIDI) oppure con il microfono.
 * La scelta vale per questo dispositivo e resta anche cambiando profilo.
 */
export function ConnectPanel({ showDiagnostics = false }: { showDiagnostics?: boolean }) {
  const { micSettings, updateMic } = useApp();
  const byMic = micSettings.enabled;
  return (
    <div className="stack">
      <fieldset>
        <legend>{tr('Come ti sente l’app')}</legend>
        <label className="choice">
          <input type="radio" name="input-kind" checked={!byMic} onChange={() => void updateMic({ enabled: false })} />
          <span>
            <b>{tr('Con il cavo')}</b>
            <br />
            <span className="small muted">{tr('Tastiera collegata al computer via USB o MIDI: è il modo più preciso.')}</span>
          </span>
        </label>
        <label className="choice">
          <input type="radio" name="input-kind" checked={byMic} onChange={() => void updateMic({ enabled: true })} />
          <span>
            <b>{tr('Con il microfono')}</b>
            <br />
            <span className="small muted">{tr('Pianoforte acustico o tastiera senza uscita MIDI: l’app ascolta le note che suoni.')}</span>
          </span>
        </label>
      </fieldset>
      {byMic ? <MicPanel /> : <CablePanel showDiagnostics={showDiagnostics} />}
    </div>
  );
}

/**
 * "Collega la tastiera": richiesta del permesso Web MIDI, elenco delle porte con il nome
 * esposto dal sistema, scelta dell'ingresso e prova guidata "Premi un tasto".
 * Il nome della porta non dimostra quale modello sia collegato: il modello si sceglie a parte.
 */
function CablePanel({ showDiagnostics }: { showDiagnostics: boolean }) {
  const { manager, hub, midi, profile } = useApp();
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const naming = profile?.naming ?? localeInfo().naming;
  // La prova «Premi un tasto» mostra solo i tasti arrivati da quando questo pannello è aperto:
  // un tasto premuto prima, in un'altra schermata, non dimostra che la tastiera funzioni adesso.
  const [countAtOpen] = useState(() => hub.getSnapshot().noteOnCount);
  const last = input.noteOnCount > countAtOpen ? input.lastNoteOn : null;

  return (
    <div className="stack">
      {midi.status === 'unsupported' && (
        <div className="banner warn" role="status">
          <p>
            <strong>{tr('Questo browser non mette a disposizione il Web MIDI.')}</strong> {tr('Apri l\'app con Chrome o Edge su un computer; su molti tablet e telefoni il Web MIDI non è disponibile.')}
          </p>
          <p>{tr('Nel frattempo puoi usare la modalità demo con la tastiera virtuale.')}</p>
        </div>
      )}

      {midi.status === 'idle' && (
        <p>
          {tr('Collega la tastiera al computer, accendila e premi «Cerca la tastiera». Il browser ti chiederà il permesso di usare i dispositivi MIDI.')}
        </p>
      )}

      {midi.status === 'requesting' && (
        <p role="status">{tr('In attesa del permesso del browser…')}</p>
      )}

      {midi.status === 'denied' && (
        <div className="banner warn" role="status">
          <p>
            <strong>{tr('Permesso MIDI negato.')}</strong> {tr('Per riprovare, consenti i dispositivi MIDI nelle impostazioni del sito (icona accanto all\'indirizzo della pagina) e premi di nuovo «Cerca la tastiera».')}
          </p>
        </div>
      )}

      {midi.status === 'error' && (
        <div className="banner error" role="alert">
          <p>
            <strong>{tr('Non riesco ad accedere al MIDI.')}</strong> {midi.errorMessage ?? tr('Errore sconosciuto.')}
          </p>
        </div>
      )}

      {midi.status !== 'unsupported' && (
        <div className="row">
          <button
            type="button"
            className={midi.status === 'ready' ? 'btn' : 'btn primary'}
            onClick={() => void manager.connect()}
            disabled={midi.status === 'requesting'}
          >
            {midi.status === 'ready' ? tr('Cerca di nuovo') : tr('Cerca la tastiera')}
          </button>
          <span className={midi.connected ? 'badge ok' : 'badge'} role="status">
            {midi.connected ? tr('Collegata: {0}', midi.selectedName ?? tr('ingresso MIDI')) : tr('Nessuna tastiera collegata')}
          </span>
        </div>
      )}

      {midi.status === 'ready' && midi.ports.length === 0 && (
        <div className="banner info" role="status">
          <p>
            <strong>{tr('Nessun ingresso MIDI trovato.')}</strong> {tr('Controlla che la tastiera sia accesa e che il cavo sia un cavo dati. L\'elenco si aggiorna da solo quando il dispositivo compare.')}
          </p>
          <p className="small">
            {tr('Una tastiera senza uscita MIDI (USB o DIN) non può essere collegata con il cavo: in quel caso scegli qui sopra «Con il microfono».')}
          </p>
        </div>
      )}

      {midi.status === 'ready' && midi.ports.length > 0 && (
        <fieldset>
          <legend>{tr('Ingresso MIDI')}</legend>
          {midi.ports.map((port) => (
            <label key={port.id} className="choice">
              <input
                type="radio"
                name="midi-port"
                checked={midi.selectedId === port.id}
                onChange={() => manager.select(port.id)}
              />
              <span>
                {port.name || tr('Ingresso senza nome')}
                {port.manufacturer ? <span className="muted"> · {port.manufacturer}</span> : null}
              </span>
            </label>
          ))}
          <p className="small muted">
            {tr('È il nome che il sistema dà alla porta: non dice con certezza quale modello è collegato, soprattutto se usi un\'interfaccia MIDI esterna.')}
          </p>
        </fieldset>
      )}

      <div className="midi-test" aria-live="polite">
        {last ? (
          <>
            {rich('Ultimo tasto ricevuto: {0} · numero MIDI {1}', <b>{midiNameWithOctave(last.midi, naming)}</b>, <b>{last.midi}</b>)}
            {last.source === 'demo' ? (
              <span className="muted"> {tr('(dalla tastiera virtuale, modalità demo)')}</span>
            ) : (
              <>{tr('· canale {0} · velocity {1}', last.channel ?? '—', last.velocity)}</>
            )}
          </>
        ) : midi.connected ? (
          <>{tr('Premi un tasto qualsiasi sulla tastiera: qui compaiono nota e numero MIDI.')}</>
        ) : (
          <>{tr('Quando la tastiera è collegata, premi un tasto: qui compaiono nota e numero MIDI.')}</>
        )}
      </div>

      {showDiagnostics && (
        <ul className="stat-list" aria-label={tr('Diagnostica MIDI')}>
          <li>
            <b>{input.held.length > 0 ? input.held.map((m) => midiNameWithOctave(m, naming)).join(' ') : '—'}</b>
            {tr('Tasti premuti ora')}
          </li>
          <li>
            <b>{input.sustainDown ? tr('Premuto') : tr('Rilasciato')}</b>
            {tr('Pedale sustain (non conta come tasto premuto)')}
          </li>
          <li>
            <b>{input.noteOnCount}</b>
            {tr('Note ricevute')}
          </li>
          <li>
            <b>{input.ignoredCount}</b>
            {tr('Altri messaggi ignorati (clock, controlli…)')}
          </li>
        </ul>
      )}
    </div>
  );
}
