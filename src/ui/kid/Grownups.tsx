import { useState } from 'react';
import type { Journey, Stage } from '../../course/journey';
import type { KidFacts } from '../../course/rewards';
import { localDay } from '../../training/daily';
import { ConnectPanel } from '../components/ConnectPanel';
import { LanguagePicker } from '../components/LanguagePicker';
import { AGE_PLANS } from '../../course/ages';
import type { AgeBand } from '../../storage/types';
import { plural } from '../labels';
import { ACCOUNTS_ON } from '../../account/config';
import { PrivacyText } from '../screens/About';
import { AccountSummary } from '../screens/Account';
import { useApp } from '../state';
import { speak, useVoiceNames, VOICE_RATES } from './voice';
import { tr } from '../../i18n';

const MINUTES = [5, 10, 15, 20];

/** Una moltiplicazione che un bambino piccolo non sa ancora fare: tiene chiusa l'area dei grandi. */
export function GrownupGate({ onOpen, onCancel }: { onOpen: () => void; onCancel: () => void }) {
  const [ask] = useState<[number, number]>(() => [6 + Math.floor(Math.random() * 4), 6 + Math.floor(Math.random() * 4)]);
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="kid-panel kid-gate"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number(value) === ask[0] * ask[1]) return onOpen();
        setWrong(true);
        setValue('');
      }}
    >
      <h1>{tr('Per i grandi')}</h1>
      <p>{tr('Qui si trovano i progressi e le impostazioni. Per entrare serve un piccolo calcolo.')}</p>
      <label className="field">
        <span>{tr('Quanto fa {0} × {1}?', ask[0], ask[1])}</span>
        <input className="inline kid-sum" type="text" inputMode="numeric" autoComplete="off" value={value} autoFocus onChange={(e) => setValue(e.target.value)} />
      </label>
      <p role="alert" className="small">
        {wrong ? tr('Non è questo il risultato: riprova.') : ''}
      </p>
      <div className="row">
        <button type="submit" className="btn primary">
          {tr('Entra')}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          {tr('Torna alla mappa')}
        </button>
      </div>
    </form>
  );
}

interface Props {
  journey: Journey;
  facts: KidFacts;
  next: Stage | null;
  stickers: number;
  stickersTotal: number;
}

/** Area dei genitori: che cosa sta imparando il bambino e le poche scelte che contano. */
export function Grownups({ journey, facts, next, stickers, stickersTotal }: Props) {
  const { profile, profiles, updateProfile, switchProfile, navigate, account } = useApp();
  if (!profile) return null;
  const course = profile.course ?? { stars: {}, stickers: {} };
  const world = next ? journey.worlds[next.world] : null;
  const weekAgo = localDay(Date.now() - 6 * 86400000);
  const week = (profile.training?.days ?? []).filter((d) => d >= weekAgo).length;
  const voice = profile.prefs.voice !== false;
  const voices = useVoiceNames();
  const setPrefs = (patch: Partial<typeof profile.prefs>) => void updateProfile({ prefs: { ...profile.prefs, ...patch } });

  return (
    <div className="kid-panel kid-grown stack">
      <h1>{tr('Per i grandi')}</h1>

      <section className="card" aria-labelledby="g-how">
        <h2 id="g-how">{tr('Come va {0}', profile.name)}</h2>
        <p>
          <progress value={facts.done} max={facts.total} aria-label={tr('Tappe fatte')} />{' '}
          {tr('{0} tappe su {1}, {2}, {3} figurine su {4}.', facts.done, facts.total, plural(facts.stars, tr('stella'), tr('stelle')), stickers, stickersTotal)}
        </p>
        <p>{tr('{0} Pochi minuti quasi ogni giorno valgono più di una sessione lunga: l’app propone una pausa dopo {1} minuti.', week === 0 ? tr('Negli ultimi sette giorni non ha ancora suonato.') : week === 1 ? tr('Negli ultimi sette giorni ha suonato in 1 giorno.') : tr('Negli ultimi sette giorni ha suonato in {0} giorni.', week), profile.minutesPerSession)}</p>
        {world && next ? (
          <p>
            <b>{tr('Adesso: «{0}».', world.title)}</b> {world.learns} {tr('La prossima tappa è «{0}».', next.title)}
          </p>
        ) : (
          <p>
            <b>{tr('Il viaggio è finito.')}</b>{' '}
            {journey.band === 'little'
              ? tr('Quando sa leggere, cambia la fascia d’età in «7–11 anni»: troverà un viaggio nuovo, con lo spartito.')
              : tr('Può continuare con l’app completa: libreria, «Impara a pezzi» e allenamento.')}
          </p>
        )}
        <p className="small muted">
          {tr('L’app sente quali tasti vengono premuti, non la posizione della mano: ogni tanto guardate insieme che il polso sia morbido e le dita curve.')}
        </p>
      </section>

      <section className="card" aria-labelledby="g-set">
        <h2 id="g-set">{tr('Impostazioni del viaggio')}</h2>
        <div className="grid two">
          <label className="field">
            <span>{tr('Pausa proposta dopo')}</span>
            <select className="inline" value={profile.minutesPerSession} onChange={(e) => void updateProfile({ minutesPerSession: Number(e.target.value) })}>
              {[...new Set([...MINUTES, profile.minutesPerSession])].sort((a, b) => a - b).map((m) => (
                <option key={m} value={m}>{tr('{0} minuti', m)}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{tr('Fascia d’età')}</span>
            <select
              className="inline"
              value={profile.ageBand}
              onChange={(e) => {
                // Con la fascia cambiano il viaggio e la durata proposta, che resta modificabile qui accanto.
                const ageBand = e.target.value as AgeBand;
                void updateProfile({ ageBand, minutesPerSession: AGE_PLANS[ageBand].minutes, ...(AGE_PLANS[ageBand].kidShell ? {} : { kidMode: undefined }) });
              }}
            >
              <option value="little">{tr('4–6 anni: giochi, voce e colori')}</option>
              <option value="child">{tr('7–11 anni: giochi, lezioni brevi e spartito')}</option>
              <option value="teen">{tr('12–17 anni: app completa')}</option>
              <option value="adult">{tr('Adulto/a: app completa')}</option>
            </select>
          </label>
        </div>
        <label className="choice">
          <input type="checkbox" checked={voice} onChange={(e) => setPrefs({ voice: e.target.checked })} />
          <span>{tr('Voce che legge le istruzioni (usa le voci italiane installate nel computer)')}</span>
        </label>
        {voice && (
          <div className="grid two">
            <label className="field">
              <span>{tr('Voce')}</span>
              <select className="inline" value={profile.prefs.voiceName ?? ''} disabled={voices.length === 0} onChange={(e) => setPrefs({ voiceName: e.target.value || undefined })}>
                <option value="">{voices.length === 0 ? tr('Nessuna voce italiana trovata') : tr('La prima disponibile')}</option>
                {voices.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tr('Velocità della voce')}</span>
              <select className="inline" value={profile.prefs.voiceRate ?? 0.95} onChange={(e) => setPrefs({ voiceRate: Number(e.target.value) })}>
                {VOICE_RATES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {voice && (
          <div className="row">
            <button type="button" className="btn small" disabled={voices.length === 0} onClick={() => speak(tr('Ciao {0}! Io sono Nomo. Suoniamo insieme?', profile.name), true)}>
              {tr('Prova la voce')}
            </button>
            {voices.length === 0 && (
              <span className="small muted">
                {tr('In Windows le voci si aggiungono da Impostazioni → Data/ora e lingua → Riconoscimento vocale. Senza voce restano i testi grandi.')}
              </span>
            )}
          </div>
        )}
        <label className="choice">
          <input type="checkbox" checked={course.openAll === true} onChange={(e) => void updateProfile({ course: { ...course, openAll: e.target.checked } })} />
          <span>{tr('Apri tutte le tappe, senza seguire l’ordine')}</span>
        </label>
        <p className="small muted">{tr('Le stelle e le figurine già vinte restano anche cambiando fascia d’età: ogni viaggio ha le sue tappe.')}</p>
        <LanguagePicker id="g-lang" />
      </section>

      <section className="card" aria-labelledby="g-kbd">
        <h2 id="g-kbd">{tr('Tastiera')}</h2>
        <ConnectPanel />
      </section>

      {ACCOUNTS_ON && (
        <section className="card" aria-labelledby="g-account">
          <h2 id="g-account">{tr('Account')}</h2>
          <AccountSummary />
          <button type="button" className="btn" onClick={() => navigate({ name: 'account' })}>
            {account.phase === 'in' ? tr('Gestisci l’account') : tr('Accedi o crea un account')}
          </button>
        </section>
      )}

      <section className="card" aria-labelledby="g-privacy">
        <h2 id="g-privacy">{tr('Privacy')}</h2>
        <PrivacyText />
      </section>

      <section className="card" aria-labelledby="g-app">
        <h2 id="g-app">{tr('App completa e profili')}</h2>
        <p>
          {tr('L’app completa ha libreria, spartiti, allenamento e impostazioni della striscia LED. Per tornare qui: Impostazioni, «Viaggio dei bambini».')}
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              void updateProfile({ kidMode: false });
              navigate({ name: 'dashboard' });
            }}
          >
            {tr('Apri l’app completa')}
          </button>
          {profiles
            .filter((p) => p.id !== profile.id)
            .map((p) => (
              <button key={p.id} type="button" className="btn" onClick={() => void switchProfile(p.id)}>{tr('Passa al profilo di {0}', p.name)}</button>
            ))}
          <button type="button" className="btn ghost" onClick={() => navigate({ name: 'onboarding' })}>
            {tr('Nuovo profilo')}
          </button>
        </div>
      </section>
    </div>
  );
}
