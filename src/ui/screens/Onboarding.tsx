import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { SESSION_DEFAULTS } from '../../config';
import { evaluateAssessment } from '../../content/assessment';
import { findPreset, GENERIC_PRESET_ID, INSTRUMENT_PRESETS, suggestPresetForPort } from '../../instruments/presets';
import { instrumentFromPreset } from '../../instruments/profile';
import type { AgeBand, Experience, Goal } from '../../storage/types';
import { ConnectPanel } from '../components/ConnectPanel';
import { AGE_LABELS, EXPERIENCE_LABELS, GOAL_LABELS, MINUTES_OPTIONS } from '../labels';
import { useApp } from '../state';

const AGE_ORDER: AgeBand[] = ['child', 'teen', 'adult'];
const EXPERIENCE_ORDER: Experience[] = ['none', 'some', 'returning', 'reader'];
const GOAL_ORDER: Goal[] = ['songs', 'reading', 'accompany', 'explore'];

/**
 * Primo avvio: profilo → tastiera (o demo) → valutazione facoltativa.
 * Non chiede la data di nascita: basta la fascia d'età, che regola solo tono e durata.
 */
export function Onboarding() {
  const { profiles, profile, midi, createProfile, updateProfile, saveInstrument, navigate } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [ageBand, setAgeBand] = useState<AgeBand>('adult');
  const [experience, setExperience] = useState<Experience>('none');
  const [goal, setGoal] = useState<Goal>('songs');
  const [minutes, setMinutes] = useState<number>(SESSION_DEFAULTS.adult);
  const [minutesTouched, setMinutesTouched] = useState(false);
  const [presetId, setPresetId] = useState<string>(GENERIC_PRESET_ID);
  const [presetTouched, setPresetTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Il nome della porta può suggerire un preset, ma non prova quale modello sia collegato.
  useEffect(() => {
    if (presetTouched) return;
    const suggested = midi.selectedName ? suggestPresetForPort(midi.selectedName) : null;
    setPresetId(suggested?.id ?? GENERIC_PRESET_ID);
  }, [midi.selectedName, presetTouched]);

  const submitProfile = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Scrivi un nome o un soprannome per il profilo.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // La rotta resta "onboarding" anche dopo la creazione, così i passi successivi non si perdono.
      navigate({ name: 'onboarding' });
      await createProfile({ name: trimmed, ageBand, experience, goal, minutesPerSession: minutes });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const saveKeyboard = async (demo: boolean) => {
    if (!profile) return;
    setBusy(true);
    try {
      if (!demo) {
        const preset = findPreset(presetId) ?? findPreset(GENERIC_PRESET_ID);
        if (preset) {
          const instrument = instrumentFromPreset(preset, profile.id);
          instrument.portId = midi.selectedId;
          instrument.portName = midi.selectedName;
          await saveInstrument(instrument, true);
        }
      }
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (kind: 'zero' | 'skipped') => {
    if (!profile) return;
    const outcome = evaluateAssessment({ kind, experience: profile.experience });
    await updateProfile({ assessment: outcome, startUnit: Math.max(0, outcome.suggestedUnit - 1) });
    navigate({ name: 'dashboard' });
  };

  const selectedPreset = findPreset(presetId);

  return (
    <div className="stack">
      <h1>Benvenuto in Piano Percorso</h1>
      <ol className="stepper" aria-label="Passi della configurazione">
        <li aria-current={step === 1 ? 'step' : undefined} className={step > 1 ? 'done' : undefined}>
          1 · Profilo
        </li>
        <li aria-current={step === 2 ? 'step' : undefined} className={step > 2 ? 'done' : undefined}>
          2 · Tastiera
        </li>
        <li aria-current={step === 3 ? 'step' : undefined}>3 · Punto di partenza</li>
      </ol>

      {step === 1 && (
        <form className="card" onSubmit={submitProfile}>
          <h2>Chi suona?</h2>
          <p className="muted">
            Ogni profilo ha il suo percorso, i suoi brani e i suoi risultati. Tutto resta su questo dispositivo.
          </p>
          <div className="field">
            <label htmlFor="ob-name">Nome o soprannome</label>
            <input
              id="ob-name"
              type="text"
              value={name}
              maxLength={30}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <fieldset>
            <legend>Fascia d'età</legend>
            <p className="small muted">
              Non chiediamo la data di nascita. La fascia serve solo ad adattare il tono dei testi e la durata proposta
              delle sessioni: il livello dipende da come suoni, non dall'età.
            </p>
            {AGE_ORDER.map((a) => (
              <label key={a} className="choice">
                <input
                  type="radio"
                  name="ob-age"
                  checked={ageBand === a}
                  onChange={() => {
                    setAgeBand(a);
                    if (!minutesTouched) setMinutes(SESSION_DEFAULTS[a]);
                  }}
                />
                <span>{AGE_LABELS[a]}</span>
              </label>
            ))}
          </fieldset>

          <fieldset>
            <legend>Esperienza</legend>
            {EXPERIENCE_ORDER.map((x) => (
              <label key={x} className="choice">
                <input type="radio" name="ob-exp" checked={experience === x} onChange={() => setExperience(x)} />
                <span>{EXPERIENCE_LABELS[x]}</span>
              </label>
            ))}
          </fieldset>

          <fieldset>
            <legend>Obiettivo</legend>
            {GOAL_ORDER.map((g) => (
              <label key={g} className="choice">
                <input type="radio" name="ob-goal" checked={goal === g} onChange={() => setGoal(g)} />
                <span>{GOAL_LABELS[g]}</span>
              </label>
            ))}
          </fieldset>

          <div className="field">
            <label htmlFor="ob-minutes">Minuti disponibili per sessione</label>
            <select
              id="ob-minutes"
              value={minutes}
              onChange={(e) => {
                setMinutes(Number(e.target.value));
                setMinutesTouched(true);
              }}
            >
              {MINUTES_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} minuti
                </option>
              ))}
            </select>
          </div>
          <p className="small muted">Potrai cambiare tutto più tardi dalle Impostazioni.</p>

          {error && (
            <div className="banner error" role="alert">
              <p>{error}</p>
            </div>
          )}
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy}>
              Continua
            </button>
            {profiles.length > 0 && (
              <button type="button" className="btn" onClick={() => navigate({ name: 'dashboard' })}>
                Annulla
              </button>
            )}
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="card">
          <h2>Collega la tastiera</h2>
          <p className="muted">
            Serve una tastiera che il browser veda come ingresso MIDI (di solito via cavo USB). Se ora non ce l'hai,
            puoi continuare in modalità demo con la tastiera virtuale e i tasti del computer.
          </p>
          <ConnectPanel />

          {midi.connected && (
            <>
              <div className="field">
                <label htmlFor="ob-model">Modello della tastiera</label>
                <select
                  id="ob-model"
                  value={presetId}
                  onChange={(e) => {
                    setPresetId(e.target.value);
                    setPresetTouched(true);
                  }}
                >
                  {INSTRUMENT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id === GENERIC_PRESET_ID ? `Modello generico / Non conosco il modello (${p.keys} tasti)` : p.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="small muted">
                Il modello serve solo a sapere quanti tasti hai ({selectedPreset?.keys ?? 61} tasti, MIDI{' '}
                {selectedPreset?.lowest}–{selectedPreset?.highest}). Il nome della porta non prova quale modello sia
                collegato: potrai verificare o ricalibrare l'estensione dalla schermata «Tastiera» premendo il tasto più
                grave e quello più acuto.
              </p>
            </>
          )}

          <div className="row">
            {midi.connected && (
              <button type="button" className="btn primary" disabled={busy} onClick={() => void saveKeyboard(false)}>
                Continua con questa tastiera
              </button>
            )}
            <button
              type="button"
              className={midi.connected ? 'btn' : 'btn primary'}
              disabled={busy}
              onClick={() => void saveKeyboard(true)}
            >
              Continua in modalità demo
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h2>Da dove partiamo?</h2>
          <p>
            Puoi fare una breve valutazione (2–5 minuti): trovare alcuni tasti, imitare una sequenza e seguire il
            metronomo. Serve solo a proporti la lezione giusta: non è un esame e potrai cambiare livello quando vuoi.
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => navigate({ name: 'assessment' })}>
              Fai la valutazione (2–5 minuti)
            </button>
            <button type="button" className="btn" onClick={() => void finish('zero')}>
              Parto da zero
            </button>
            <button type="button" className="btn ghost" onClick={() => void finish('skipped')}>
              Salta la valutazione
            </button>
          </div>
          <p className="small muted">
            «Parto da zero» ti porta alla prima lezione. «Salta» sceglie un punto di partenza dall'esperienza che hai
            indicato.
          </p>
        </div>
      )}
    </div>
  );
}
