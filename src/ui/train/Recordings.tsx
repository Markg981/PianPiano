import { useEffect, useMemo, useRef, useState } from 'react';
import { writeWav } from '../../audio/wav';
import { writeMidi } from '../../music/midi-file/write';
import { localDay } from '../../training/daily';
import { download, safeFileName } from '../download';
import { newId } from '../../instruments/profile';
import type { Recording } from '../../storage/types';
import { Recorder, recordingEvents } from '../../training/recorder';
import { useDemoKeys } from '../components/useDemoKeys';
import { formatDate, formatDuration, plural } from '../labels';
import { useApp } from '../state';
import { tr } from '../../i18n';

/** Registrazioni: solo le note (quando, quanto, quanto forte), quindi occupano pochissimo. */
export function Recordings() {
  const { profile, recordings, saveRecording, deleteRecording, hub, synth } = useApp();
  const [recorder] = useState(() => new Recorder());
  const [on, setOn] = useState(false);
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const playingRef = useRef<string | null>(null);
  useDemoKeys(hub, 60, 36, 96);

  useEffect(() => {
    if (!on) return;
    return hub.onNote((e) => {
      recorder.add(e);
      setCount(recorder.count);
    });
  }, [on, hub, recorder]);
  useEffect(() => () => synth.stopPreview(), [synth]);

  const toggle = () => {
    synth.stopPreview();
    if (!on) {
      recorder.start();
      setCount(0);
      setOn(true);
      return;
    }
    setOn(false);
    const take = recorder.take(performance.now());
    if (profile && take.notes.length) {
      void saveRecording({ id: newId('rec'), profileId: profile.id, pieceId: null, title: tr('Registrazione libera'), at: Date.now(), ...take });
    }
  };
  const play = (r: Recording) => {
    const same = playingRef.current === r.id;
    synth.stopPreview();
    if (same) return;
    synth.ensure();
    if (synth.playNotes(recordingEvents(r), () => { playingRef.current = null; setPlaying(null); })) {
      playingRef.current = r.id;
      setPlaying(r.id);
    }
  };

  const fileName = (r: Recording) => safeFileName(`${r.title} ${localDay(r.at)}`);
  const saveMidi = (r: Recording) => download(`${fileName(r)}.mid`, writeMidi(r.notes, r.title), 'audio/midi');
  const saveWav = async (r: Recording) => {
    setMaking(r.id);
    setFailed(false);
    try {
      const buffer = await synth.render(recordingEvents(r));
      if (!buffer) throw new Error('render');
      download(`${fileName(r)}.wav`, writeWav([buffer.getChannelData(0), buffer.getChannelData(1)], buffer.sampleRate), 'audio/wav');
    } catch {
      setFailed(true);
    } finally {
      setMaking(null);
    }
  };

  // Stesso brano registrato in giorni lontani: è lì che si sentono i progressi.
  const pairs = useMemo(() => {
    const by = new Map<string, Recording[]>();
    for (const r of recordings) if (r.pieceId) by.set(r.pieceId, [...(by.get(r.pieceId) ?? []), r]);
    return [...by.values()].map((l) => ({ last: l[0], first: l[l.length - 1] })).filter((p) => p.last.at - p.first.at > 6 * 86400000);
  }, [recordings]);

  const row = (r: Recording, label?: string) => (
    <li key={(label ?? '') + r.id} className="spread">
      <span>
        <b>{label ?? r.title}</b>
        <br />
        <span className="small muted">
          {formatDate(r.at)}, {formatDuration(r.durationSec)}, {plural(r.notes.length, tr('nota'), tr('note'))}
        </span>
      </span>
      <span className="row">
        <button type="button" className="btn small" aria-label={`${playing === r.id ? tr('Ferma') : tr('Ascolta')}: ${r.title}, ${formatDate(r.at)}`} onClick={() => play(r)}>
          {playing === r.id ? tr('Ferma') : tr('Ascolta')}
        </button>
        {!label && (
          <>
            <button type="button" className="btn small ghost" aria-label={tr('Scarica come MIDI: {0}, {1}', r.title, formatDate(r.at))} onClick={() => saveMidi(r)}>
              MIDI
            </button>
            <button type="button" className="btn small ghost" disabled={making !== null} aria-label={tr('Scarica come WAV: {0}, {1}', r.title, formatDate(r.at))} onClick={() => void saveWav(r)}>
              {making === r.id ? '…' : 'WAV'}
            </button>
          </>
        )}
        {!label &&
          (asking === r.id ? (
            <>
              <button type="button" className="btn small danger" onClick={() => void deleteRecording(r.id)}>
                {tr('Conferma eliminazione')}
              </button>
              <button type="button" className="btn small ghost" onClick={() => setAsking(null)}>
                {tr('Annulla')}
              </button>
            </>
          ) : (
            <button type="button" className="btn small ghost" aria-label={tr('Elimina: {0}, {1}', r.title, formatDate(r.at))} onClick={() => setAsking(r.id)}>
              {tr('Elimina')}
            </button>
          ))}
      </span>
    </li>
  );

  return (
    <>
      <section className="player">
        <div className="row">
          <button type="button" className={`btn ${on ? 'danger' : 'primary'}`} onClick={toggle}>
            {on ? tr('Ferma e salva') : tr('Registra')}
          </button>
          <span role="status">{on ? tr('Sto registrando: {0}', plural(count, tr('nota'), tr('note'))) : tr('Suona quello che vuoi. Il tempo parte dalla prima nota.')}</span>
        </div>
        <p className="small muted">
          {tr('L’app salva le note e la forza con cui le suoni, non l’audio: il riascolto usa il suono dell’app. Dopo ogni brano puoi conservare anche quell’esecuzione.')}
        </p>
      </section>
      {pairs.length > 0 && (
        <section className="card">
          <h2>{tr('Prima e adesso')}</h2>
          {pairs.map((p) => (
            <div key={p.last.pieceId}>
              <h3>{p.last.title}</h3>
              <ul className="list">
                {row(p.first, tr('La prima volta'))}
                {row(p.last, tr('L’ultima'))}
              </ul>
            </div>
          ))}
        </section>
      )}
      <section className="card">
        <h2>{tr('Tutte le registrazioni')}</h2>
        {recordings.length > 0 && <p className="small muted">{tr('Puoi scaricarle: MIDI per aprirle in un programma di musica, WAV per ascoltarle o mandarle a qualcuno.')}</p>}
        {failed && (
          <p className="banner error" role="alert">
            {tr('Non sono riuscito a preparare il file audio su questo dispositivo. Il file MIDI funziona sempre.')}
          </p>
        )}
        {recordings.length ? <ul className="list">{recordings.map((r) => row(r))}</ul> : <p>{tr('Qui trovi le registrazioni che conservi, dalla più recente.')}</p>}
      </section>
    </>
  );
}
