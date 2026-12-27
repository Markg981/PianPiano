import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { SESSION_DEFAULTS } from '../../config';
import { evaluateAssessment } from '../../content/assessment';
import { findPreset, GENERIC_PRESET_ID, INSTRUMENT_PRESETS, suggestPresetForPort } from '../../instruments/presets';
import { instrumentFromPreset } from '../../instruments/profile';
import type { AgeBand, Experience, Goal } from '../../storage/types';
import { ConnectPanel } from '../components/ConnectPanel';
import { AGE_ORDER, AGE_PLANS } from '../../course/ages';
import { AGE_LABELS, AGE_NOTES, EXPERIENCE_LABELS, GOAL_LABELS, MINUTES_OPTIONS } from '../labels';
import { LanguagePicker } from '../components/LanguagePicker';
import { ACCOUNTS_ON } from '../../account/config';
import { useApp } from '../state';
import { tr } from '../../i18n';

const EXPERIENCE_ORDER: Experience[] = ['none', 'some', 'returning', 'reader'];
const GOAL_ORDER: Goal[] = ['songs', 'reading', 'accompany', 'explore'];

/**
 * Primo avvio: profilo → tastiera (o demo) → valutazione facoltativa.
 * Non chiede la data di nascita: basta la fascia d'età, che decide la forma del percorso.
 * Per i bambini compila un adulto: niente domande su esperienza e obiettivi, niente valutazione.
 */
export function Onboarding() {
  const { profiles, profile, midi, hears, createProfile, updateProfile, saveInstrument, navigate, account } = useApp();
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
      setError(tr('Scrivi un nome o un soprannome per il profilo.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // La rotta resta "onboarding" anche dopo la creazione, così i passi successivi non si perdono.
      navigate({ name: 'onboarding' });
      await createProfile({ name: trimmed, ageBand, experience: forKid ? 'none' : experience, goal: forKid ? 'songs' : goal, minutesPerSession: minutes });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
      // I bambini partono dall'inizio del loro viaggio: nessuna valutazione.
      if (AGE_PLANS[profile.ageBand].kidShell) return void (await finish('zero'));
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const selectedPreset = findPreset(presetId);
  const forKid = AGE_PLANS[ageBand].kidShell;

  return (
    <div className="stack">
      <h1>{tr('Benvenuto in PianPiano')}</h1>
      <LanguagePicker id="ob-lang" />
      <ol className="stepper" aria-label={tr('Passi della configurazione')}>
        <li aria-current={step === 1 ? 'step' : undefined} className={step > 1 ? 'done' : undefined}>
          {tr('1 · Profilo')}
        </li>
        <li aria-current={step === 2 ? 'step' : undefined} className={step > 2 ? 'done' : undefined}>
          {tr('2 · Tastiera')}
        </li>
        <li aria-current={step === 3 ? 'step' : undefined}>{tr('3 · Punto di partenza')}</li>
      </ol>

      {step === 1 && ACCOUNTS_ON && account.phase !== 'in' && (
        <div className="banner info spread">
          <span>{tr('Hai già un account? Accedi e ritrovi qui i tuoi profili. Per suonare non serve.')}</span>
          <button type="button" className="btn small" onClick={() => navigate({ name: 'account' })}>
            {tr('Accedi')}
          </button>
        </div>
      )}

      {step === 1 && (
        <form className="card" onSubmit={submitProfile}>
          <h2>{tr('Chi suona?')}</h2>
          <p className="muted">
            {account.phase === 'in'
              ? tr('Ogni profilo ha il suo percorso, i suoi brani e i suoi risultati. Anche questo andrà nel tuo account.')
              : tr('Ogni profilo ha il suo percorso, i suoi brani e i suoi risultati. Tutto resta su questo dispositivo.')}
          </p>
          <div className="field">
            <label htmlFor="ob-name">{tr('Nome o soprannome')}</label>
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
            <legend>{tr('Fascia d\'età')}</legend>
            <p className="small muted">
              {tr('Non chiediamo la data di nascita. La fascia d\'età decide com\'è fatto il percorso: quanto dura una sessione, quanto c\'è da leggere e che cosa si incontra per primo. Si può cambiare in ogni momento.')}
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
                <span>
                  {AGE_LABELS[a]}
                  <span className="small muted choice-note">{AGE_NOTES[a]}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {forKid && (
            <div className="banner info">
              <p>
                {tr('Questo profilo è per un bambino: completa tu questi passi, poi lascia la tastiera a lui o a lei. L\'area «Per i grandi» ti mostrerà i progressi e le impostazioni.')}
              </p>
            </div>
          )}

          <fieldset hidden={forKid}>
            <legend>{tr('Esperienza')}</legend>
            {EXPERIENCE_ORDER.map((x) => (
              <label key={x} className="choice">
                <input type="radio" name="ob-exp" checked={experience === x} onChange={() => setExperience(x)} />
                <span>{EXPERIENCE_LABELS[x]}</span>
              </label>
            ))}
          </fieldset>

          <fieldset hidden={forKid}>
            <legend>{tr('Obiettivo')}</legend>
            {GOAL_ORDER.map((g) => (
              <label key={g} className="choice">
                <input type="radio" name="ob-goal" checked={goal === g} onChange={() => setGoal(g)} />
                <span>{GOAL_LABELS[g]}</span>
              </label>
            ))}
          </fieldset>

          <div className="field">
            <label htmlFor="ob-minutes">{forKid ? tr('Minuti prima della pausa') : tr('Minuti disponibili per sessione')}</label>
            <select
              id="ob-minutes"
              value={minutes}
              onChange={(e) => {
                setMinutes(Number(e.target.value));
                setMinutesTouched(true);
              }}
            >
              {MINUTES_OPTIONS.map((m) => (
                <option key={m} value={m}>{tr('{0} minuti', m)}</option>
              ))}
            </select>
          </div>
          <p className="small muted">{tr('Potrai cambiare tutto più tardi dalle Impostazioni.')}</p>

          {error && (
            <div className="banner error" role="alert">
              <p>{error}</p>
            </div>
          )}
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy}>
              {tr('Continua')}
            </button>
            {profiles.length > 0 && (
              <button type="button" className="btn" onClick={() => navigate({ name: 'dashboard' })}>
                {tr('Annulla')}
              </button>
            )}
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="card">
          <h2>{tr('Collega la tastiera')}</h2>
          <p className="muted">
            {tr('L’app può sentirti in due modi: con il cavo, se hai una tastiera che il browser vede come ingresso MIDI (di solito via USB), oppure con il microfono, per un pianoforte acustico o una tastiera senza uscita MIDI. Se ora non hai lo strumento, puoi continuare in modalità demo con la tastiera virtuale e i tasti del computer.')}
          </p>
          <ConnectPanel />

          {hears && (
            <>
              <div className="field">
                <label htmlFor="ob-model">{tr('Modello della tastiera')}</label>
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
                      {p.id === GENERIC_PRESET_ID ? tr('Modello generico / Non conosco il modello ({0} tasti)', p.keys) : p.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="small muted">
                {midi.connected
                  ? tr('Il modello serve solo a sapere quanti tasti hai ({0} tasti, MIDI {1}–{2}). Il nome della porta non prova quale modello sia collegato: potrai verificare o ricalibrare l’estensione dalla schermata «Tastiera» premendo il tasto più grave e quello più acuto.', selectedPreset?.keys ?? 61, selectedPreset?.lowest ?? 36, selectedPreset?.highest ?? 96)
                  : tr('Il modello serve a sapere quanti tasti ha lo strumento ({0} tasti): l’app cerca le note solo lì. Per un pianoforte scegli «Generica 88 tasti».', selectedPreset?.keys ?? 61)}
              </p>
            </>
          )}

          <div className="row">
            {hears && (
              <button type="button" className="btn primary" disabled={busy} onClick={() => void saveKeyboard(false)}>
                {midi.connected ? tr('Continua con questa tastiera') : tr('Continua con il microfono')}
              </button>
            )}
            <button
              type="button"
              className={hears ? 'btn' : 'btn primary'}
              disabled={busy}
              onClick={() => void saveKeyboard(true)}
            >
              {tr('Continua in modalità demo')}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h2>{tr('Da dove partiamo?')}</h2>
          <p>
            {tr('Puoi fare una breve valutazione (2–5 minuti): trovare alcuni tasti, imitare una sequenza e seguire il metronomo. Serve solo a proporti la lezione giusta: non è un esame e potrai cambiare livello quando vuoi.')}
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => navigate({ name: 'assessment' })}>
              {tr('Fai la valutazione (2–5 minuti)')}
            </button>
            <button type="button" className="btn" onClick={() => void finish('zero')}>
              {tr('Parto da zero')}
            </button>
            <button type="button" className="btn ghost" onClick={() => void finish('skipped')}>
              {tr('Salta la valutazione')}
            </button>
          </div>
          <p className="small muted">
            {tr('«Parto da zero» ti porta alla prima lezione. «Salta» sceglie un punto di partenza dall\'esperienza che hai indicato.')}
          </p>
        </div>
      )}
    </div>
  );
}
