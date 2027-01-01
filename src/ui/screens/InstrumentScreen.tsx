import { useEffect, useState } from 'react';
import { DEFAULT_CHOICE, instrumentFromChoice, MAX_KEYS, MIN_KEYS, type KeyboardChoice } from '../../instruments/choice';
import { KeyboardForm } from '../components/KeyboardForm';
import { findPreset, suggestPresetForPort } from '../../instruments/presets';
import {
  applyCalibration,
  calibrationBack,
  calibrationNote,
  calibrationResult,
  instrumentKeyCount,
  middleCWarning,
  skipMiddleC,
  startCalibration,
} from '../../instruments/profile';
import type { CalibrationState, InstrumentProfile } from '../../instruments/profile';
import { MIDDLE_C, midiLabel } from '../../music/pitch';
import { LatencyCard } from '../components/LatencyCard';
import { ConnectPanel } from '../components/ConnectPanel';
import { InstrumentTraits } from '../components/InstrumentTraits';
import { VirtualKeyboard } from '../components/VirtualKeyboard';
import { formatDate } from '../labels';
import { useApp } from '../state';
import { tr } from '../../i18n';
import { rich } from '../../i18n/rich';

interface Calibration {
  state: CalibrationState;
  /** Strumento che si sta ricalibrando; null per uno nuovo. */
  target: InstrumentProfile | null;
  name: string;
}

const GENERIC_GUIDE = [
  tr('Guarda sul retro. Una presa USB quadrata, o piccola come quella di un telefono, spesso chiamata «USB TO HOST» o «USB MIDI», va collegata al computer con un cavo adatto ai dati. La presa USB rettangolare per le chiavette non serve.'),
  tr('Se ci sono solo le prese MIDI rotonde serve un’interfaccia USB-MIDI: la presa OUT della tastiera va all’ingresso IN dell’interfaccia.'),
  tr('Accendi la tastiera, apri PianPiano in Chrome o Edge e premi «Cerca la tastiera». Se non compare, controlla sul sito della marca se serve un driver.'),
  tr('Se è un pianoforte acustico, o non ha nessuna di queste prese, scegli «Con il microfono»: non serve alcun cavo.'),
  tr('Riporta a zero trasposizione e ottava, poi premi «Misura l’estensione»: così l’app conosce i tuoi tasti, qualunque sia il modello.'),
];

const CALIBRATION_PROMPTS: Record<CalibrationState['step'], string> = {
  lowest: tr('Premi il tasto più a sinistra della tastiera (il più grave).'),
  highest: tr('Ora premi il tasto più a destra (il più acuto).'),
  middleC:
    tr('Se sai dov’è, premi il Do centrale. Serve a capire se la tastiera trasmette con trasposizione o ottava spostata.'),
  done: tr('Calibrazione completata: controlla il riepilogo e salva.'),
};

export function InstrumentScreen() {
  const { profile, instruments, instrument, hub, midi, mic, saveInstrument, setActiveInstrument, deleteInstrument } = useApp();
  const [adding, setAdding] = useState<KeyboardChoice>(DEFAULT_CHOICE);
  const [calib, setCalib] = useState<Calibration | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [checkingC, setCheckingC] = useState(false);
  const [checkedC, setCheckedC] = useState<number | null>(null);

  const calibrating = calib !== null && calib.state.step !== 'done';

  useEffect(() => {
    if (!calibrating) return;
    return hub.onNote((e) => {
      // Dal microfono i tasti estremi non si riconoscono con sicurezza: lì l'estensione si indica a schermo.
      if (e.type !== 'noteOn' || e.source === 'mic') return;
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
  const portSuggestion = midi.connected ? suggestPresetForPort(midi.selectedName) : null;
  // La guida di un modello solo a chi ce l'ha; per tutte le altre marche vale quella generale.
  const model = findPreset(instrument?.presetId) ?? portSuggestion;
  const guide = model?.guide ?? null;
  const result = calib ? calibrationResult(calib.state) : null;

  const withPort = (instr: InstrumentProfile): InstrumentProfile =>
    midi.connected ? { ...instr, portId: midi.selectedId, portName: midi.selectedName } : instr;

  const addKeyboard = () => {
    void saveInstrument(withPort(instrumentFromChoice(adding, profile.id)), true);
    setAdding(DEFAULT_CHOICE);
  };

  const saveCalibration = () => {
    if (!calib || !result) return;
    const name = calib.name.trim() || tr('La mia tastiera');
    const base = calib.target ? { ...calib.target, name } : { profileId: profile.id, name };
    void saveInstrument(withPort(applyCalibration(base, result)), true);
    setCalib(null);
  };

  const checkWarning = checkedC !== null ? middleCWarning(checkedC - MIDDLE_C) : null;

  return (
    <div className="stack">
      <h1>{tr('La tua tastiera')}</h1>

      <section className="card" aria-labelledby="ins-connect">
        <h2 id="ins-connect">{tr('Collega la tastiera')}</h2>
        <ConnectPanel showDiagnostics />
        {midi.connected && (
          <p className="small muted">{tr('Il nome della porta è quello che il sistema comunica al browser: non prova quale modello sia collegato, soprattutto con un’interfaccia MIDI esterna.{0}', portSuggestion && !portSuggestion.generic
              ? tr(' Dal nome potrebbe trattarsi di una {0}: se è così, puoi aggiungerla qui sotto.', portSuggestion.label)
              : '')}</p>
        )}
      </section>

      <section className="card" aria-labelledby="ins-middle">
        <h2 id="ins-middle">{tr('Verifica il Do centrale')}</h2>
        <p>
          {rich('Premi «Verifica» e poi il Do centrale della tastiera: dovresti leggere {0}. L’app valuta i numeri MIDI ricevuti, non le etichette stampate sui tasti.', <b>{midiLabel(MIDDLE_C, naming)}</b>)}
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
            {checkingC ? tr('In attesa di un tasto…') : tr('Verifica')}
          </button>
          {checkingC && (
            <button type="button" className="btn ghost" onClick={() => setCheckingC(false)}>
              {tr('Annulla')}
            </button>
          )}
        </div>
        <div role="status" aria-live="polite">
          {checkedC !== null &&
            (checkedC === MIDDLE_C ? (
              <p className="banner ok">{tr('✓ Ricevuto {0}: è il Do centrale.', midiLabel(checkedC, naming))}</p>
            ) : (
              <div className="banner warn">
                <p>
                  {rich('Ricevuto {0}, non {1}.', <b>{midiLabel(checkedC, naming)}</b>, midiLabel(MIDDLE_C, naming))}
                </p>
                <p>{tr('{0} Riporta a zero trasposizione e ottava sullo strumento, oppure ricalibra qui sotto.', checkWarning ??
                    tr('Se hai premuto un altro tasto, riprova. Se era proprio il Do centrale, la tastiera sta trasmettendo note spostate.'))}</p>
              </div>
            ))}
        </div>
      </section>

      <LatencyCard />

      <section className="card" aria-labelledby="ins-saved">
        <h2 id="ins-saved">{tr('I tuoi strumenti')}</h2>
        <p className="small muted">
          {tr('Puoi salvare più strumenti, per esempio la tastiera di casa e il pianoforte della lezione. Cambiare strumento non tocca lezioni, preferiti o progressi nei brani.')}
        </p>
        <fieldset className="stack">
          <legend className="visually-hidden">{tr('Strumento attivo')}</legend>
          <label className="choice">
            <input type="radio" name="active-instrument" checked={!instrument} onChange={() => void setActiveInstrument(null)} />
            <span>
              <b>{tr('Nessuno strumento salvato')}</b>
              <br />
              <span className="small muted">{tr('Si usa un’estensione predefinita di 61 tasti, da {0} a {1}.', midiLabel(36, naming), midiLabel(96, naming))}</span>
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
                    <b>{ins.name}</b> · {tr('{0} tasti', instrumentKeyCount(ins))}
                    <br />
                    <span className="small muted">{tr('Da {0} a {1} · {2}{3}', midiLabel(ins.lowest, naming), midiLabel(ins.highest, naming), ins.kind === 'calibrated'
                        ? `${
                            ins.calibratedBy === 'manual'
                              ? tr('estensione indicata a mano sullo schermo, non ricevuta dallo strumento')
                              : tr('estensione misurata dai tasti')
                          }${ins.calibratedAt ? tr(' il {0}', formatDate(ins.calibratedAt)) : ''}`
                        : !preset ? tr('estensione indicata da te, non ancora misurata') : tr('estensione dal modello{0}', preset?.rangeBasis === 'assumed' ? tr(', presunta: non ancora misurata') : ''), ins.portName ? tr(' · ultima porta: «{0}»', ins.portName) : '')}</span>
                  </span>
                </label>
                <div className="row">
                  <button
                    type="button"
                    className="btn small"
                    aria-label={ins.kind === 'calibrated' ? tr('Ricalibra «{0}»', ins.name) : tr('Misura l’estensione di «{0}»', ins.name)}
                    onClick={() => {
                      setConfirmDelete(null);
                      setCalib({ state: startCalibration(), target: ins, name: ins.name });
                    }}
                  >
                    {ins.kind === 'calibrated' ? tr('Ricalibra') : tr('Misura l’estensione')}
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
                      >{tr('Conferma: elimina «{0}»', ins.name)}</button>
                      <button type="button" className="btn ghost small" onClick={() => setConfirmDelete(null)}>
                        {tr('Annulla')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn ghost small"
                      aria-label={tr('Elimina «{0}»', ins.name)}
                      onClick={() => setConfirmDelete(ins.id)}
                    >
                      {tr('Elimina')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </fieldset>
      </section>

      {instrument && <InstrumentTraits key={instrument.id} instrument={instrument} />}

      <section className="card" aria-labelledby="ins-add">
        <h2 id="ins-add">{tr('Aggiungi uno strumento')}</h2>
        <div className="grid two">
          <div className="stack">
            <h3>{tr('Descrivendola')}</h3>
            <p className="small">{tr('Qualunque marca e qualunque numero di tasti, da {0} a {1}.', MIN_KEYS, MAX_KEYS)}</p>
            <KeyboardForm id="add" value={adding} naming={naming} onChange={setAdding} />
            <div>
              <button type="button" className="btn" onClick={addKeyboard}>
                {tr('Aggiungi e usa questo strumento')}
              </button>
            </div>
          </div>
          <div className="stack">
            <h3>{tr('Misurando la tastiera')}</h3>
            <p className="small">
              {tr('Funziona con qualsiasi marca: premi il tasto più grave, il più acuto e, se vuoi, il Do centrale. L’app salva i numeri MIDI ricevuti davvero. Rifallo se cambi trasposizione o ottava sullo strumento.')}
            </p>
            <div>
              <button
                type="button"
                className="btn"
                disabled={calib !== null}
                onClick={() => setCalib({ state: startCalibration(), target: null, name: tr('La mia tastiera') })}
              >
                {tr('Calibra un nuovo strumento')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {calib && (
        <section className="card accent" aria-labelledby="ins-calib">
          <h2 id="ins-calib">{calib.target ? tr('Calibrazione di «{0}»', calib.target.name) : tr('Calibrazione di un nuovo strumento')}</h2>
          <ol className="stepper">
            {(['lowest', 'highest', 'middleC', 'done'] as const).map((step, i, all) => {
              const at = all.indexOf(calib.state.step);
              return (
                <li key={step} aria-current={calib.state.step === step ? 'step' : undefined} className={i < at ? 'done' : undefined}>
                  {[tr('Tasto più grave'), tr('Tasto più acuto'), tr('Do centrale'), tr('Riepilogo')][i]}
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
            <li>{tr('Tasto più grave: {0}', calib.state.lowest !== null ? midiLabel(calib.state.lowest, naming) : '—')}</li>
            <li>{tr('Tasto più acuto: {0}', calib.state.highest !== null ? midiLabel(calib.state.highest, naming) : '—')}</li>
            <li>{tr('Do centrale: {0}', calib.state.middleC !== null
                ? midiLabel(calib.state.middleC, naming)
                : calib.state.step === 'done'
                  ? tr('non indicato')
                  : '—')}</li>
          </ul>

          {calib.state.step !== 'done' && (
            <>
              <p className="small muted">
                {mic.listening
                  ? tr('Con il microfono i tasti si indicano qui sotto: dal suono dei tasti più gravi e più acuti l’estensione non si misura in modo sicuro.')
                  : tr('Senza tastiera MIDI collegata puoi indicare i tasti qui sotto: utile per uno strumento senza uscita MIDI.')}
              </p>
              <VirtualKeyboard
                low={21}
                high={108}
                labels="names"
                naming={naming}
                onDown={(m) => hub.demoNoteOn(m)}
                onUp={(m) => hub.demoNoteOff(m)}
                ariaLabel={tr('Tastiera a 88 tasti per indicare l’estensione')}
              />
            </>
          )}

          {result && (
            <div className="stack">
              <p>
                {rich('{0}, da {1} a {2}.', <b>{tr('{0} tasti', result.keys)}</b>, midiLabel(result.lowest, naming), midiLabel(result.highest, naming))}
              </p>
              {result.by === 'manual' && (
                <p className="small muted">
                  {tr('Hai indicato almeno un tasto sulla tastiera a schermo: l’estensione verrà salvata come «indicata a mano», non come misurata dallo strumento. Quando colleghi la tastiera puoi ricalibrarla premendo i tasti veri.')}
                </p>
              )}
              {middleCWarning(result.middleCOffset) && (
                <p className="banner warn">{middleCWarning(result.middleCOffset)}</p>
              )}
              <label className="field">
                <span>{tr('Nome dello strumento')}</span>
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
                {tr('Salva strumento')}
              </button>
            )}
            {calib.state.step === 'middleC' && (
              <button type="button" className="btn" onClick={() => setCalib({ ...calib, state: skipMiddleC(calib.state) })}>
                {tr('Salta il Do centrale')}
              </button>
            )}
            {calib.state.step !== 'lowest' && (
              <button type="button" className="btn ghost" onClick={() => setCalib({ ...calib, state: calibrationBack(calib.state) })}>
                {tr('Indietro')}
              </button>
            )}
            <button type="button" className="btn ghost" onClick={() => setCalib(null)}>
              {tr('Annulla')}
            </button>
          </div>
        </section>
      )}

      {!guide && (
        <section className="card" aria-labelledby="ins-guide">
          <h2 id="ins-guide">{tr('Collegare la tastiera, di qualunque marca')}</h2>
          <ol className="steps">
            {GENERIC_GUIDE.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
      )}
      {guide && (
        <section className="card" aria-labelledby="ins-guide">
          <h2 id="ins-guide">{tr('Collegare la {0}', model!.label)}</h2>
          <p className="small muted">
            {tr('Indicazioni ricavate dai manuali ufficiali {0}.', model!.brand ?? '')} {rich('{0}: segui la verifica manuale del README la prima volta che colleghi la tastiera.', <b>{tr('Non sono state provate su uno strumento reale')}</b>)}
          </p>
          <ol className="steps">
            {guide.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3>{tr('Dal manuale')}</h3>
          <ul>
            {guide.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <div className="banner warn">
            <p>
              <b>{tr('Da verificare sul tuo strumento')}</b>
            </p>
            <ul>
              {guide.toVerify.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
          </div>
          <p className="small">
            {tr('Fonti:')}{' '}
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
        <h2 id="ins-compat">{tr('Altre tastiere e collegamenti')}</h2>
        <ul>
          <li>
            <b>{tr('USB-MIDI:')}</b> {tr('qualsiasi tastiera, pianoforte digitale o controller che il sistema operativo espone al browser come ingresso MIDI, di qualunque marca.')}
          </li>
          <li>
            <b>{tr('Prese MIDI DIN:')}</b> {tr('tramite un’interfaccia USB-MIDI, se la sua porta compare nell’elenco qui sopra.')}
          </li>
          <li>
            <b>{tr('Bluetooth MIDI:')}</b> {tr('non è garantito. Funziona solo se sistema e browser espongono la tastiera come ingresso MIDI; verificalo con «Premi un tasto» prima di contarci.')}
          </li>
          <li>
            <b>{tr('Pianoforte acustico o tastiera senza uscita MIDI:')}</b> {tr('scegli qui sopra «Con il microfono»: l’app ascolta le note che suoni. È meno preciso del cavo e serve una stanza tranquilla.')}
          </li>
          <li>
            <b>{tr('Browser:')}</b> {tr('per il cavo serve un browser con Web MIDI, come Chrome o Edge su computer; su tablet e telefoni spesso manca, e allora si usa il microfono, che funziona in tutti i browser recenti.')}
          </li>
        </ul>
      </section>
    </div>
  );
}
