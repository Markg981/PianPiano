import { useState, useSyncExternalStore } from 'react';
import { midiNameWithOctave } from '../../music/pitch';
import { useApp } from '../state';

/**
 * "Collega la tastiera": richiesta del permesso Web MIDI, elenco delle porte con il nome
 * esposto dal sistema, scelta dell'ingresso e prova guidata "Premi un tasto".
 * Il nome della porta non dimostra quale modello sia collegato: il modello si sceglie a parte.
 */
export function ConnectPanel({ showDiagnostics = false }: { showDiagnostics?: boolean }) {
  const { manager, hub, midi, profile } = useApp();
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const naming = profile?.naming ?? 'it';
  // La prova «Premi un tasto» mostra solo i tasti arrivati da quando questo pannello è aperto:
  // un tasto premuto prima, in un'altra schermata, non dimostra che la tastiera funzioni adesso.
  const [countAtOpen] = useState(() => hub.getSnapshot().noteOnCount);
  const last = input.noteOnCount > countAtOpen ? input.lastNoteOn : null;

  return (
    <div className="stack">
      {midi.status === 'unsupported' && (
        <div className="banner warn" role="status">
          <p>
            <strong>Questo browser non mette a disposizione il Web MIDI.</strong> Apri l'app con Chrome o Edge su un
            computer; su molti tablet e telefoni il Web MIDI non è disponibile.
          </p>
          <p>Nel frattempo puoi usare la modalità demo con la tastiera virtuale.</p>
        </div>
      )}

      {midi.status === 'idle' && (
        <p>
          Collega la tastiera al computer, accendila e premi «Cerca la tastiera». Il browser ti chiederà il permesso di
          usare i dispositivi MIDI.
        </p>
      )}

      {midi.status === 'requesting' && (
        <p role="status">In attesa del permesso del browser…</p>
      )}

      {midi.status === 'denied' && (
        <div className="banner warn" role="status">
          <p>
            <strong>Permesso MIDI negato.</strong> Per riprovare, consenti i dispositivi MIDI nelle impostazioni del
            sito (icona accanto all'indirizzo della pagina) e premi di nuovo «Cerca la tastiera».
          </p>
        </div>
      )}

      {midi.status === 'error' && (
        <div className="banner error" role="alert">
          <p>
            <strong>Non riesco ad accedere al MIDI.</strong> {midi.errorMessage ?? 'Errore sconosciuto.'}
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
            {midi.status === 'ready' ? 'Cerca di nuovo' : 'Cerca la tastiera'}
          </button>
          <span className={midi.connected ? 'badge ok' : 'badge'} role="status">
            {midi.connected ? `Collegata: ${midi.selectedName ?? 'ingresso MIDI'}` : 'Nessuna tastiera collegata'}
          </span>
        </div>
      )}

      {midi.status === 'ready' && midi.ports.length === 0 && (
        <div className="banner info" role="status">
          <p>
            <strong>Nessun ingresso MIDI trovato.</strong> Controlla che la tastiera sia accesa e che il cavo sia un
            cavo dati. L'elenco si aggiorna da solo quando il dispositivo compare.
          </p>
          <p className="small">
            Una tastiera senza uscita MIDI (USB o DIN) non può essere riconosciuta: in quel caso restano disponibili la
            guida visiva e la modalità demo.
          </p>
        </div>
      )}

      {midi.status === 'ready' && midi.ports.length > 0 && (
        <fieldset>
          <legend>Ingresso MIDI</legend>
          {midi.ports.map((port) => (
            <label key={port.id} className="choice">
              <input
                type="radio"
                name="midi-port"
                checked={midi.selectedId === port.id}
                onChange={() => manager.select(port.id)}
              />
              <span>
                {port.name || 'Ingresso senza nome'}
                {port.manufacturer ? <span className="muted"> · {port.manufacturer}</span> : null}
              </span>
            </label>
          ))}
          <p className="small muted">
            È il nome che il sistema dà alla porta: non dice con certezza quale modello è collegato, soprattutto se usi
            un'interfaccia MIDI esterna.
          </p>
        </fieldset>
      )}

      <div className="midi-test" aria-live="polite">
        {last ? (
          <>
            Ultimo tasto ricevuto: <b>{midiNameWithOctave(last.midi, naming)}</b> · numero MIDI <b>{last.midi}</b>
            {last.source === 'demo' ? (
              <span className="muted"> (dalla tastiera virtuale, modalità demo)</span>
            ) : (
              <>
                {' '}
                · canale {last.channel ?? '—'} · velocity {last.velocity}
              </>
            )}
          </>
        ) : midi.connected ? (
          <>Premi un tasto qualsiasi sulla tastiera: qui compaiono nota e numero MIDI.</>
        ) : (
          <>Quando la tastiera è collegata, premi un tasto: qui compaiono nota e numero MIDI.</>
        )}
      </div>

      {showDiagnostics && (
        <ul className="stat-list" aria-label="Diagnostica MIDI">
          <li>
            <b>{input.held.length > 0 ? input.held.map((m) => midiNameWithOctave(m, naming)).join(' ') : '—'}</b>
            Tasti premuti ora
          </li>
          <li>
            <b>{input.sustainDown ? 'Premuto' : 'Rilasciato'}</b>
            Pedale sustain (non conta come tasto premuto)
          </li>
          <li>
            <b>{input.noteOnCount}</b>
            Note ricevute
          </li>
          <li>
            <b>{input.ignoredCount}</b>
            Altri messaggi ignorati (clock, controlli…)
          </li>
        </ul>
      )}
    </div>
  );
}
