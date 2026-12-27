import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { APP_INFO } from '../../config';
import { UNITS } from '../../content/lessons';
import { namingSample, type NoteNaming } from '../../music/pitch';
import type { PianoStatus } from '../../audio/piano';
import type { SoundKind } from '../../audio/synth';
import { backupFileName, exportBackup, parseBackupText, restoreBackup } from '../../storage/backup';
import type { AgeBand, BackupData, Experience, Goal, LearnerProfile } from '../../storage/types';
import { AGE_ORDER, AGE_PLANS } from '../../course/ages';
import { AGE_LABELS, AGE_NOTES, AGE_SHORT, EXPERIENCE_LABELS, GOAL_LABELS, MINUTES_OPTIONS, plural } from '../labels';
import { LanguagePicker } from '../components/LanguagePicker';
import { LedSettingsCard } from '../components/LedSettingsCard';
import { KidSettingsCard } from '../components/KidSettingsCard';
import { download } from '../download';
import { ACCOUNTS_ON } from '../../account/config';
import { AccountSummary } from './Account';
import { useApp } from '../state';
import { localeTag, tr } from '../../i18n';
import { rich } from '../../i18n/rich';

const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

type RestoreMode = 'merge' | 'replace';

interface PendingRestore {
  fileName: string;
  data: BackupData;
}

const PIANO_NOTES: Record<PianoStatus, string> = {
  idle: tr('Un pianoforte a coda registrato nota per nota. Si carica alla prima nota.'),
  loading: tr('Sto caricando le note del pianoforte: intanto suona il timbro sintetico.'),
  ready: tr('Pianoforte pronto.'),
  error: tr('Alcune note del pianoforte non sono arrivate: per quelle suona il timbro sintetico.'),
};

/** Che cosa aspettarsi dal timbro scelto e a che punto è il caricamento dei campioni. */
function PianoNote({ chosen }: { chosen: SoundKind }) {
  const { synth } = useApp();
  const status = useSyncExternalStore(synth.piano.subscribe, synth.piano.getStatus);
  return (
    <span id="sound-note" className="small muted">
      {chosen === 'synth' ? tr('Un suono semplice, generato dal browser: non scarica nulla.') : PIANO_NOTES[status]}{' '}
      {chosen === 'piano' && status === 'error' && (
        <button type="button" className="btn small" onClick={() => synth.piano.retry()}>
          {tr('Riprova')}
        </button>
      )}
    </span>
  );
}

function ProfileForm({ profile }: { profile: LearnerProfile }) {
  const { updateProfile, navigate } = useApp();
  const [name, setName] = useState(profile.name);
  const [ageBand, setAgeBand] = useState<AgeBand>(profile.ageBand);
  const [experience, setExperience] = useState<Experience>(profile.experience);
  const [goal, setGoal] = useState<Goal>(profile.goal);
  const [minutes, setMinutes] = useState(profile.minutesPerSession);
  const [naming, setNaming] = useState<NoteNaming>(profile.naming);
  const [startUnit, setStartUnit] = useState(profile.startUnit);
  const [keySound, setKeySound] = useState(profile.prefs.keySound);
  const [sound, setSound] = useState<SoundKind>(profile.prefs.sound ?? 'piano');
  const [saved, setSaved] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await updateProfile({
      name: trimmed,
      ageBand,
      // Cambiata la fascia, è di nuovo lei a decidere tra viaggio dei bambini e app completa.
      ...(ageBand !== profile.ageBand ? { kidMode: undefined } : {}),
      experience,
      goal,
      minutesPerSession: minutes,
      naming,
      startUnit,
      prefs: { ...profile.prefs, keySound, sound },
    });
    setSaved(true);
  };

  const touch = () => setSaved(false);
  /** Con la fascia cambia anche la durata proposta; resta modificabile qui sotto. */
  const changeAge = (next: AgeBand) => {
    setAgeBand(next);
    setMinutes(next === profile.ageBand ? profile.minutesPerSession : AGE_PLANS[next].minutes);
  };

  return (
    <form className="stack" onSubmit={(e) => void submit(e)} onChange={touch}>
      <div className="grid two">
        <label className="field">
          <span>{tr('Nome o soprannome')}</span>
          <input className="inline" type="text" value={name} maxLength={40} required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>{tr('Fascia d’età')}</span>
          <select className="inline" value={ageBand} aria-describedby="age-note" onChange={(e) => changeAge(e.target.value as AgeBand)}>
            {AGE_ORDER.map((a) => (
              <option key={a} value={a}>
                {AGE_LABELS[a]}
              </option>
            ))}
          </select>
          <span id="age-note" className="small muted">
            {AGE_NOTES[ageBand]}
            {ageBand !== profile.ageBand && AGE_PLANS[ageBand].kidShell ? tr(' Salvando si apre il viaggio dei bambini.') : ''}
          </span>
        </label>
        <label className="field">
          <span>{tr('Esperienza')}</span>
          <select className="inline" value={experience} onChange={(e) => setExperience(e.target.value as Experience)}>
            {(Object.keys(EXPERIENCE_LABELS) as Experience[]).map((x) => (
              <option key={x} value={x}>
                {EXPERIENCE_LABELS[x]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{tr('Obiettivo')}</span>
          <select className="inline" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
            {(Object.keys(GOAL_LABELS) as Goal[]).map((g) => (
              <option key={g} value={g}>
                {GOAL_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{tr('Minuti per sessione')}</span>
          <select className="inline" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {[...new Set([...MINUTES_OPTIONS, profile.minutesPerSession])]
              .sort((a, b) => a - b)
              .map((m) => (
                <option key={m} value={m}>{tr('{0} minuti', m)}</option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>{tr('Nomi delle note')}</span>
          <select className="inline" value={naming} onChange={(e) => setNaming(e.target.value as NoteNaming)}>
            <option value="it">{namingSample('it')}</option>
            <option value="en">{namingSample('en')}</option>
          </select>
        </label>
        <label className="field">
          <span>{tr('Suono dell’app')}</span>
          <select className="inline" value={sound} aria-describedby="sound-note" onChange={(e) => setSound(e.target.value as SoundKind)}>
            <option value="piano">{tr('Pianoforte')}</option>
            <option value="synth">{tr('Sintetico, più leggero')}</option>
          </select>
          <PianoNote chosen={sound} />
        </label>
        <label className="field">
          <span>{tr('Punto di partenza del percorso')}</span>
          <select className="inline" value={startUnit} onChange={(e) => setStartUnit(Number(e.target.value))}>
            {UNITS.map((u) => (
              <option key={u.unit} value={u.unit - 1}>{tr('Unità {0} · {1}', u.unit, u.title)}</option>
            ))}
          </select>
        </label>
        <label className="choice">
          <input type="checkbox" checked={keySound} onChange={(e) => setKeySound(e.target.checked)} />
          <span>
            {tr('Suono dal computer quando premo un tasto MIDI')}
            <br />
            <span className="small muted">{tr('Lascialo spento se senti già la tastiera: eviti il doppio suono.')}</span>
          </span>
        </label>
      </div>
      <p className="small muted">
        {tr('La fascia d’età decide com’è fatto il percorso, il tono dei testi e la durata proposta, non il livello: quello dipende da come suoni. Le lezioni restano tutte accessibili.')}
      </p>
      <div className="row">
        <button type="submit" className="btn primary">
          {tr('Salva le modifiche')}
        </button>
        <button type="button" className="btn" onClick={() => navigate({ name: 'assessment' })}>
          {tr('Rifai la valutazione iniziale')}
        </button>
        <span role="status" aria-live="polite" className="small">
          {saved ? tr('✓ Modifiche salvate') : ''}
        </span>
      </div>
    </form>
  );
}

const LAST_EXPORT_META = 'lastExportAt';
const LONG_DATE = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });

/** Quando è stata fatta l'ultima copia e se il browser può cancellare l'archivio per fare spazio. */
function StorageStatus() {
  const { repo } = useApp();
  const [lastExport, setLastExport] = useState<number | null | undefined>(undefined);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void repo?.getMeta<number>(LAST_EXPORT_META).then((at) => alive && setLastExport(at ?? null));
    void navigator.storage?.persisted?.().then((ok) => alive && setPersisted(ok));
    return () => {
      alive = false;
    };
  }, [repo]);

  if (lastExport === undefined) return null;
  return (
    <div className="banner info">
      <p>
        <b>{tr('Ultima copia:')}</b> {lastExport === null ? tr('non ne hai ancora salvata una.') : `${LONG_DATE.format(lastExport)}.`}{' '}
        {persisted === true && tr('Il browser conserva questi dati in modo permanente.')}
        {persisted === false && tr('Il browser può cancellare questi dati se sul disco manca spazio.')}
      </p>
      {persisted === false && (
        <button type="button" className="btn small" onClick={() => void navigator.storage.persist().then(setPersisted)}>
          {tr('Chiedi al browser di conservarli')}
        </button>
      )}
    </div>
  );
}

export function Settings() {
  const { profile, profiles, repo, switchProfile, deleteProfile, reload, navigate, account } = useApp();
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [restoreErrors, setRestoreErrors] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [restoreNote, setRestoreNote] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1>(0);
  const [busy, setBusy] = useState(false);
  const [exports, setExports] = useState(0);

  if (!profile) return null;

  const doExport = async () => {
    if (!repo) return;
    setExportNote(null);
    try {
      const data = await exportBackup(repo);
      download(backupFileName(), JSON.stringify(data, null, 2), 'application/json');
      await repo.setMeta(LAST_EXPORT_META, Date.now());
      setExports((n) => n + 1);
      setExportNote(
        tr('Copia creata: {0}, {1}, {2}.', plural(data.profiles.length, tr('profilo'), tr('profili')), plural(data.attempts.length, tr('risultato'), tr('risultati')), plural(data.importedPieces.length, tr('brano importato'), tr('brani importati'))),
      );
    } catch (err) {
      setExportNote(tr('Esportazione non riuscita: {0}', err instanceof Error ? err.message : String(err)));
    }
  };

  const onBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPending(null);
    setRestoreErrors([]);
    setRestoreNote(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setRestoreErrors([tr('«{0}» è troppo grande per essere una copia di {1}.', file.name, APP_INFO.name)]);
      return;
    }
    const validation = parseBackupText(await file.text());
    if (!validation.ok) {
      setRestoreErrors(validation.errors);
      return;
    }
    setPending({ fileName: file.name, data: validation.data });
  };

  const doRestore = async () => {
    if (!repo || !pending) return;
    setBusy(true);
    try {
      await restoreBackup(repo, pending.data, mode);
      await reload();
      setRestoreNote(
        mode === 'replace'
          ? tr('Ripristino completato: i dati di questo dispositivo sono stati sostituiti con quelli della copia.')
          : tr('Ripristino completato: i dati della copia sono stati aggiunti a quelli già presenti.'),
      );
      setPending(null);
    } catch (err) {
      setRestoreErrors([tr('Ripristino non riuscito: {0}', err instanceof Error ? err.message : String(err))]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <h1>{tr('Impostazioni')}</h1>

      <section className="card" aria-labelledby="set-lang">
        <h2 id="set-lang">{tr('Lingua dell’app')}</h2>
        <LanguagePicker id="set-lang-pick" />
      </section>

      <section className="card" aria-labelledby="set-profile">
        <h2 id="set-profile">{tr('Il tuo profilo')}</h2>
        <ProfileForm key={profile.id} profile={profile} />
      </section>

      {ACCOUNTS_ON && (
        <section className="card" aria-labelledby="set-account">
          <h2 id="set-account">{tr('Account')}</h2>
          <AccountSummary />
          <button type="button" className="btn" onClick={() => navigate({ name: 'account' })}>
            {account.phase === 'in' ? tr('Gestisci l’account') : tr('Accedi o crea un account')}
          </button>
        </section>
      )}

      <KidSettingsCard />

      <LedSettingsCard />

      <section className="card" aria-labelledby="set-profiles">
        <h2 id="set-profiles">{tr('Profili su questo dispositivo')}</h2>
        <p className="small muted">{tr('Ogni profilo ha lezioni, strumenti, brani importati e risultati separati.')}</p>
        <ul className="list">
          {profiles.map((p) => (
            <li key={p.id} className="spread">
              <span>
                <b>{p.name}</b> <span className="small muted">· {AGE_SHORT[p.ageBand]}</span>
              </span>
              {p.id === profile.id ? (
                <span className="chip ok">{tr('Profilo attivo')}</span>
              ) : (
                <button
                  type="button"
                  className="btn small"
                  aria-label={tr('Passa a questo profilo: {0}', p.name)}
                  onClick={() => void switchProfile(p.id)}
                >
                  {tr('Passa a questo profilo')}
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => navigate({ name: 'onboarding' })}>
          {tr('Nuovo profilo')}
        </button>
      </section>

      <section className="card" aria-labelledby="set-backup">
        <h2 id="set-backup">{tr('Copia e ripristino dei dati')}</h2>
        <p>
          {account.phase === 'in'
            ? tr('I dati sono in questo browser e nel tuo account. Una copia in un file resta utile se vuoi conservarli per conto tuo.')
            : tr('I dati restano su questo dispositivo, nel browser. Nessuna telemetria: l’app non invia nulla a nessun server. Per non perderli se cancelli i dati del browser, o per spostarli, salva una copia.')}
        </p>
        <div className="row">
          <button type="button" className="btn" disabled={!repo} onClick={() => void doExport()}>
            {tr('Esporta tutti i dati (file JSON)')}
          </button>
          <label className="btn" htmlFor="set-restore-file">
            {tr('Ripristina da una copia…')}
          </label>
          <input
            id="set-restore-file"
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(e) => void onBackupFile(e)}
          />
        </div>
        <StorageStatus key={exports} />
        <p className="small muted">{tr('La copia contiene tutti i profili di questo dispositivo ed è in formato «{0}», versione {1}.', APP_INFO.exportFormat, APP_INFO.schemaVersion)}</p>
        <div role="status" aria-live="polite">
          {exportNote && <p className="banner info">{exportNote}</p>}
          {restoreNote && <p className="banner ok">{restoreNote}</p>}
        </div>
        {restoreErrors.length > 0 && (
          <div className="banner error" role="alert">
            <p>
              <b>{tr('Il file non può essere ripristinato.')}</b> {tr('Nessun dato è stato modificato.')}
            </p>
            <ul>
              {restoreErrors.slice(0, 8).map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
            {restoreErrors.length > 8 && <p className="small">{tr('…e altri {0} problemi.', restoreErrors.length - 8)}</p>}
          </div>
        )}
        {pending && (
          <div className="banner info">
            <p>
              {rich(
                '{0} è una copia valida del {1}: {2} ({3}), {4}, {5}, {6}.',
                <b>«{pending.fileName}»</b>,
                pending.data.exportedAt.slice(0, 10),
                plural(pending.data.profiles.length, tr('profilo'), tr('profili')),
                pending.data.profiles.map((p) => p.name).join(', '),
                plural(pending.data.instruments.length, tr('strumento'), tr('strumenti')),
                plural(pending.data.attempts.length, tr('risultato'), tr('risultati')),
                plural(pending.data.importedPieces.length, tr('brano importato'), tr('brani importati')),
              )}
            </p>
            <fieldset className="stack">
              <legend>{tr('Come vuoi ripristinare?')}</legend>
              <label className="choice">
                <input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                <span>
                  <b>{tr('Aggiungi ai dati presenti')}</b>
                  <br />
                  <span className="small muted">
                    {tr('I profili della copia si aggiungono; se uno esiste già qui, viene aggiornato con la versione della copia.')}
                  </span>
                </span>
              </label>
              <label className="choice">
                <input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                <span>
                  <b>{tr('Sostituisci tutto')}</b>
                  <br />
                  <span className="small muted">
                    {tr('Cancella tutti i profili e i dati di questo dispositivo e li sostituisce con la copia. Non si può annullare.')}{' '}
                    {account.phase === 'in' && tr('Lo stesso succede nell’account e sugli altri dispositivi collegati.')}
                  </span>
                </span>
              </label>
            </fieldset>
            <div className="row">
              <button
                type="button"
                className={mode === 'replace' ? 'btn danger' : 'btn primary'}
                disabled={busy}
                onClick={() => void doRestore()}
              >
                {mode === 'replace' ? tr('Sostituisci tutti i dati con la copia') : tr('Aggiungi i dati della copia')}
              </button>
              <button type="button" className="btn ghost" onClick={() => setPending(null)}>
                {tr('Annulla')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="set-delete">
        <h2 id="set-delete">{tr('Elimina il profilo')}</h2>
        <p>
          {tr('Elimina «{0}» con le sue lezioni, i suoi strumenti, i brani importati e i risultati. Gli altri profili non vengono toccati.', profile.name)}{' '}
          {account.phase === 'in' && <b>{tr('Sparisce anche dall’account e dagli altri dispositivi collegati.')}</b>}
        </p>
        {deleteStep === 0 ? (
          <button type="button" className="btn danger" onClick={() => setDeleteStep(1)}>{tr('Elimina il profilo «{0}»…', profile.name)}</button>
        ) : (
          <div className="banner warn" role="alert">
            <p>
              <b>{tr('Non si può annullare.')}</b> {tr('Se vuoi conservare i dati, esporta prima una copia qui sopra.')}
            </p>
            <div className="row">
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  setDeleteStep(0);
                  void deleteProfile(profile.id);
                }}
              >{tr('Sì, elimina definitivamente «{0}»', profile.name)}</button>
              <button type="button" className="btn ghost" onClick={() => setDeleteStep(0)}>
                {tr('Annulla')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
