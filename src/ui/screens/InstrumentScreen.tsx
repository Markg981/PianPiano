import { useEffect, useState } from 'react';
import { findPreset, GENERIC_PRESET_ID, INSTRUMENT_PRESETS, suggestPresetForPort } from '../../instruments/presets';
import {
  applyCalibration,
  calibrationBack,
  calibrationNote,
  calibrationResult,
  instrumentFromPreset,
  instrumentKeyCount,
  middleCWarning,
  skipMiddleC,
  startCalibration,
} from '../../instruments/profile';
import type { CalibrationState, InstrumentProfile } from '../../instruments/profile';
import { MIDDLE_C, midiLabel } from '../../music/pitch';
import { ConnectPanel } from '../components/ConnectPanel';
import { VirtualKeyboard } from '../components/VirtualKeyboard';
import { formatDate } from '../labels';
import { useApp } from '../state';

interface Calibration {
  state: CalibrationState;
  /** Strumento che si sta ricalibrando; null per uno nuovo. */
  target: InstrumentProfile | null;
  name: string;
}

const CALIBRATION_PROMPTS: Record<CalibrationState['step'], string> = {
  lowest: 'Premi il tasto più a sinistra della tastiera (il più grave).',
  highest: 'Ora premi il tasto più a destra (il più acuto).',
  middleC:
    'Se sai dov’è, premi il Do centrale. Serve a capire se la tastiera trasmette con trasposizione o ottava spostata.',
  done: 'Calibrazione completata: controlla il riepilogo e salva.',
};

function presetLabel(id: string, label: string): string {
  return id === GENERIC_PRESET_ID ? `Modello generico / Non conosco il modello (${label})` : label;
}

export function InstrumentScreen() {
  const { profile, instruments, instrument, hub, midi, saveInstrument, setActiveInstrument, deleteInstrument } = useApp();
  const [presetId, setPresetId] = useState(GENERIC_PRESET_ID);
  const [calib, setCalib] = useState<Calibration | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [checkingC, setCheckingC] = useState(false);
  const [checkedC, setCheckedC] = useState<number | null>(null);

  const calibrating = calib !== null && calib.state.step !== 'done';

  useEffect(() => {
    if (!calibrating) return;
    return hub.onNote((e) => {
      if (e.type !== 'noteOn') return;
      setCalib((c) => (c ? { ...c, state: calibrationNote(c.state, e.midi, e.source) } : c));
    });
  }, [hub, calibrating]);

  useEffect(() => {
    if (!checkingC || calibrating) return;
    return hub.onNote((e) => {
      if (e.type !== 'noteOn') return;
      setCheckedC(e.midi);
      setCheckingC(false);
    });
  }, [hub, checkingC, calibrating]);

  if (!profile) return null;
  const naming = profile.naming;
  const guide = findPreset('yamaha-psr-e383')?.guide ?? null;
  const portSuggestion = midi.connected ? suggestPresetForPort(midi.selectedName) : null;
  const result = calib ? calibrationResult(calib.state) : null;
  const selectedPreset = findPreset(presetId);

  const withPort = (instr: InstrumentProfile): InstrumentProfile =>
    midi.connected ? { ...instr, portId: midi.selectedId, portName: midi.selectedName } : instr;

  const addFromPreset = () => {
    if (!selectedPreset) return;
    void saveInstrument(withPort(instrumentFromPreset(selectedPreset, profile.id)), true);
  };

  const saveCalibration = () => {
    if (!calib || !result) return;
    const name = calib.name.trim() || 'La mia tastiera';
    const base = calib.target ? { ...calib.target, name } : { profileId: profile.id, name };
    void saveInstrument(withPort(applyCalibration(base, result)), true);
    setCalib(null);
  };

  const checkWarning = checkedC !== null ? middleCWarning(checkedC - MIDDLE_C) : null;

  return (
    <div className="stack">
      <h1>La tua tastiera</h1>

      <section className="card" aria-labelledby="ins-connect">
        <h2 id="ins-connect">Collega la tastiera</h2>
        <ConnectPanel showDiagnostics />
        {midi.connected && (
          <p className="small muted">
            Il nome della porta è quello che il sistema comunica al browser: non prova quale modello sia collegato,
            soprattutto con un’interfaccia MIDI esterna.
            {portSuggestion && !portSuggestion.generic
              ? ` Dal nome potrebbe trattarsi di una ${portSuggestion.label}: se è così, puoi aggiungerla qui sotto.`
              : ''}
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="ins-middle">
        <h2 id="ins-middle">Verifica il Do centrale</h2>
        <p>
          Premi «Verifica» e poi il Do centrale della tastiera: dovresti leggere <b>{midiLabel(MIDDLE_C, naming)}</b>.
          L’app valuta i numeri MIDI ricevuti, non le etichette stampate sui tasti.
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            disabled={checkingC || calibrating}
            onClick={() => {
              setCheckedC(null);
              setCheckingC(true);
            }}
          >
            {checkingC ? 'In attesa di un tasto…' : 'Verifica'}
          </button>
          {checkingC && (
            <button type="button" className="btn ghost" onClick={() => setCheckingC(false)}>
              Annulla
            </button>
          )}
        </div>
        <div role="status" aria-live="polite">
          {checkedC !== null &&
            (checkedC === MIDDLE_C ? (
              <p className="banner ok">✓ Ricevuto {midiLabel(checkedC, naming)}: è il Do centrale.</p>
            ) : (
              <div className="banner warn">
                <p>
                  Ricevuto <b>{midiLabel(checkedC, naming)}</b>, non {midiLabel(MIDDLE_C, naming)}.
                </p>
                <p>
                  {checkWarning ??
                    'Se hai premuto un altro tasto, riprova. Se era proprio il Do centrale, la tastiera sta trasmettendo note spostate.'}{' '}
                  Riporta a zero trasposizione e ottava sullo strumento, oppure ricalibra qui sotto.
                </p>
              </div>
            ))}
        </div>
      </section>

      <section className="card" aria-labelledby="ins-saved">
        <h2 id="ins-saved">I tuoi strumenti</h2>
        <p className="small muted">
          Puoi salvare più strumenti, per esempio la tastiera di casa e il pianoforte della lezione. Cambiare strumento
          non tocca lezioni, preferiti o progressi nei brani.
        </p>
        <fieldset className="stack">
          <legend className="visually-hidden">Strumento attivo</legend>
          <label className="choice">
            <input type="radio" name="active-instrument" checked={!instrument} onChange={() => void setActiveInstrument(null)} />
            <span>
              <b>Nessuno strumento salvato</b>
              <br />
              <span className="small muted">
                Si usa un’estensione predefinita di 61 tasti, da {midiLabel(36, naming)} a {midiLabel(96, naming)}.
              </span>
            </span>
          </label>
          {instruments.map((ins) => {
            const preset = findPreset(ins.presetId);
            return (
              <div key={ins.id} className="stack">
                <label className="choice">
                  <input
                    type="radio"
                    name="active-instrument"
                    checked={instrument?.id === ins.id}
                    onChange={() => void setActiveInstrument(ins.id)}
                  />
                  <span>
                    <b>{ins.name}</b> · {instrumentKeyCount(ins)} tasti
                    <br />
                    <span className="small muted">
                      Da {midiLabel(ins.lowest, naming)} a {midiLabel(ins.highest, naming)} ·{' '}
                      {ins.kind === 'calibrated'
                        ? `${
                            ins.calibratedBy === 'manual'
                              ? 'estensione indicata a mano sullo schermo, non ricevuta dallo strumento'
                              : 'estensione misurata dai tasti'
                          }${ins.calibratedAt ? ` il ${formatDate(ins.calibratedAt)}` : ''}`
                        : `estensione dal modello${preset?.rangeBasis === 'assumed' ? ', presunta: non ancora misurata' : ''}`}
                      {ins.portName ? ` · ultima porta: «${ins.portName}»` : ''}
                    </span>
                  </span>
                </label>
                <div className="row">
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${ins.kind === 'calibrated' ? 'Ricalibra' : 'Misura l’estensione di'} «${ins.name}»`}
                    onClick={() => {
                      setConfirmDelete(null);
                      setCalib({ state: startCalibration(), target: ins, name: ins.name });
                    }}
                  >
                    {ins.kind === 'calibrated' ? 'Ricalibra' : 'Misura l’estensione'}
                  </button>
                  {confirmDelete === ins.id ? (
                    <>
                      <button
                        type="button"
                        className="btn danger small"
                        onClick={() => {
                          setConfirmDelete(null);
                          void deleteInstrument(ins.id);
                        }}
                      >
                        Conferma: elimina «{ins.name}»
                      </button>
                      <button type="button" className="btn ghost small" onClick={() => setConfirmDelete(null)}>
                        Annulla
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn ghost small"
                      aria-label={`Elimina «${ins.name}»`}
                      onClick={() => setConfirmDelete(ins.id)}
                    >
                      Elimina
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </fieldset>
      </section>

      <section className="card" aria-labelledby="ins-add">
        <h2 id="ins-add">Aggiungi uno strumento</h2>
        <div className="grid two">
          <div className="stack">
            <h3>Da un modello</h3>
            <label className="field">
              <span>Modello</span>
              <select className="inline" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
                {INSTRUMENT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {presetLabel(p.id, p.label)}
                  </option>
                ))}
              </select>
            </label>
            {selectedPreset && (
              <p className="small muted">
                {selectedPreset.keys} tasti, da {midiLabel(selectedPreset.lowest, naming)} a{' '}
                {midiLabel(selectedPreset.highest, naming)}.
                {selectedPreset.rangeBasis === 'assumed'
                  ? ' Questa estensione è presunta: è la più comune per questo numero di tasti, ma va confermata misurandola.'
                  : ''}
              </p>
            )}
            <div>
              <button type="button" className="btn" onClick={addFromPreset}>
                Aggiungi e usa questo strumento
              </button>
            </div>
          </div>
          <div className="stack">
            <h3>Misurando la tastiera</h3>
            <p className="small">
              Funziona con qualsiasi marca: premi il tasto più grave, il più acuto e, se vuoi, il Do centrale. L’app
              salva i numeri MIDI ricevuti davvero. Rifallo se cambi trasposizione o ottava sullo strumento.
            </p>
            <div>
              <button
                type="button"
                className="btn"
                disabled={calib !== null}
                onClick={() => setCalib({ state: startCalibration(), target: null, name: 'La mia tastiera' })}
              >
                Calibra un nuovo strumento
              </button>
            </div>
          </div>
        </div>
      </section>

      {calib && (
        <section className="card accent" aria-labelledby="ins-calib">
          <h2 id="ins-calib">{calib.target ? `Calibrazione di «${calib.target.name}»` : 'Calibrazione di un nuovo strumento'}</h2>
          <ol className="stepper">
            {(['lowest', 'highest', 'middleC', 'done'] as const).map((step, i, all) => {
              const at = all.indexOf(calib.state.step);
              return (
                <li key={step} aria-current={calib.state.step === step ? 'step' : undefined} className={i < at ? 'done' : undefined}>
                  {['Tasto più grave', 'Tasto più acuto', 'Do centrale', 'Riepilogo'][i]}
                </li>
              );
            })}
          </ol>
          <p role="status" aria-live="polite">
            <b>{CALIBRATION_PROMPTS[calib.state.step]}</b>
          </p>
          {calib.state.error && (
            <p className="banner warn" role="alert">
              {calib.state.error}
            </p>
          )}
          <ul className="small">
            <li>Tasto più grave: {calib.state.lowest !== null ? midiLabel(calib.state.lowest, naming) : '—'}</li>
            <li>Tasto più acuto: {calib.state.highest !== null ? midiLabel(calib.state.highest, naming) : '—'}</li>
            <li>
              Do centrale:{' '}
              {calib.state.middleC !== null
                ? midiLabel(calib.state.middleC, naming)
                : calib.state.step === 'done'
                  ? 'non indicato'
                  : '—'}
            </li>
          </ul>

          {calib.state.step !== 'done' && (
            <>
              <p className="small muted">
                Senza tastiera MIDI collegata puoi indicare i tasti qui sotto: utile per uno strumento senza uscita MIDI.
              </p>
              <VirtualKeyboard
                low={21}
                high={108}
                labels="names"
                naming={naming}
                onDown={(m) => hub.demoNoteOn(m)}
                onUp={(m) => hub.demoNoteOff(m)}
                ariaLabel="Tastiera a 88 tasti per indicare l’estensione"
              />
            </>
          )}

          {result && (
            <div className="stack">
              <p>
                <b>{result.keys} tasti</b>, da {midiLabel(result.lowest, naming)} a {midiLabel(result.highest, naming)}.
              </p>
              {result.by === 'manual' && (
                <p className="small muted">
                  Hai indicato almeno un tasto sulla tastiera a schermo: l’estensione verrà salvata come «indicata a mano»,
                  non come misurata dallo strumento. Quando colleghi la tastiera puoi ricalibrarla premendo i tasti veri.
                </p>
              )}
              {middleCWarning(result.middleCOffset) && (
                <p className="banner warn">{middleCWarning(result.middleCOffset)}</p>
              )}
              <label className="field">
                <span>Nome dello strumento</span>
                <input
                  className="inline"
                  type="text"
                  value={calib.name}
                  maxLength={40}
                  onChange={(e) => setCalib({ ...calib, name: e.target.value })}
                />
              </label>
            </div>
          )}

          <div className="row">
            {result && (
              <button type="button" className="btn primary" onClick={saveCalibration}>
                Salva strumento
              </button>
            )}
            {calib.state.step === 'middleC' && (
              <button type="button" className="btn" onClick={() => setCalib({ ...calib, state: skipMiddleC(calib.state) })}>
                Salta il Do centrale
              </button>
            )}
            {calib.state.step !== 'lowest' && (
              <button type="button" className="btn ghost" onClick={() => setCalib({ ...calib, state: calibrationBack(calib.state) })}>
                Indietro
              </button>
            )}
            <button type="button" className="btn ghost" onClick={() => setCalib(null)}>
              Annulla
            </button>
          </div>
        </section>
      )}

      {guide && (
        <section className="card" aria-labelledby="ins-guide">
          <h2 id="ins-guide">Collegare la Yamaha PSR-E383</h2>
          <p className="small muted">
            Indicazioni ricavate dai manuali ufficiali Yamaha. <b>Non sono state provate su uno strumento reale</b>:
            segui la verifica manuale del README la prima volta che colleghi la tastiera.
          </p>
          <ol className="steps">
            {guide.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3>Dal manuale</h3>
          <ul>
            {guide.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <div className="banner warn">
            <p>
              <b>Da verificare sul tuo strumento</b>
            </p>
            <ul>
              {guide.toVerify.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
          </div>
          <p className="small">
            Fonti:{' '}
            {guide.sources.map((s, i) => (
              <span key={s.url}>
                {i > 0 ? ' · ' : ''}
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.label}
                </a>
              </span>
            ))}
          </p>
        </section>
      )}

      <section className="card" aria-labelledby="ins-compat">
        <h2 id="ins-compat">Altre tastiere e collegamenti</h2>
        <ul>
          <li>
            <b>USB-MIDI:</b> qualsiasi tastiera, pianoforte digitale o controller che il sistema operativo espone al
            browser come ingresso MIDI, di qualunque marca.
          </li>
          <li>
            <b>Prese MIDI DIN:</b> tramite un’interfaccia USB-MIDI, se la sua porta compare nell’elenco qui sopra.
          </li>
          <li>
            <b>Bluetooth MIDI:</b> non è garantito. Funziona solo se sistema e browser espongono la tastiera come
            ingresso MIDI; verificalo con «Premi un tasto» prima di contarci.
          </li>
          <li>
            <b>Tastiera senza uscita MIDI:</b> l’app non può sentire cosa suoni. Restano la guida visiva e la modalità
            demo con la tastiera sullo schermo.
          </li>
          <li>
            <b>Browser:</b> serve un browser con Web MIDI, come Chrome o Edge su computer. Su tablet il supporto dipende
            da sistema e browser: se manca, l’app lo segnala e resta la modalità demo.
          </li>
        </ul>
      </section>
    </div>
  );
}
