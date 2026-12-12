import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { APP_INFO } from '../../config';
import { UNITS } from '../../content/lessons';
import type { NoteNaming } from '../../music/pitch';
import { backupFileName, exportBackup, parseBackupText, restoreBackup } from '../../storage/backup';
import type { AgeBand, BackupData, Experience, Goal, LearnerProfile } from '../../storage/types';
import { AGE_LABELS, AGE_SHORT, EXPERIENCE_LABELS, GOAL_LABELS, MINUTES_OPTIONS, plural } from '../labels';
import { useApp } from '../state';

const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

type RestoreMode = 'merge' | 'replace';

interface PendingRestore {
  fileName: string;
  data: BackupData;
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
  const [saved, setSaved] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await updateProfile({
      name: trimmed,
      ageBand,
      experience,
      goal,
      minutesPerSession: minutes,
      naming,
      startUnit,
      prefs: { ...profile.prefs, keySound },
    });
    setSaved(true);
  };

  const touch = () => setSaved(false);

  return (
    <form className="stack" onSubmit={(e) => void submit(e)} onChange={touch}>
      <div className="grid two">
        <label className="field">
          <span>Nome o soprannome</span>
          <input className="inline" type="text" value={name} maxLength={40} required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Fascia d’età</span>
          <select className="inline" value={ageBand} onChange={(e) => setAgeBand(e.target.value as AgeBand)}>
            {(Object.keys(AGE_LABELS) as AgeBand[]).map((a) => (
              <option key={a} value={a}>
                {AGE_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Esperienza</span>
          <select className="inline" value={experience} onChange={(e) => setExperience(e.target.value as Experience)}>
            {(Object.keys(EXPERIENCE_LABELS) as Experience[]).map((x) => (
              <option key={x} value={x}>
                {EXPERIENCE_LABELS[x]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Obiettivo</span>
          <select className="inline" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
            {(Object.keys(GOAL_LABELS) as Goal[]).map((g) => (
              <option key={g} value={g}>
                {GOAL_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Minuti per sessione</span>
          <select className="inline" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {[...new Set([...MINUTES_OPTIONS, profile.minutesPerSession])]
              .sort((a, b) => a - b)
              .map((m) => (
                <option key={m} value={m}>
                  {m} minuti
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>Nomi delle note</span>
          <select className="inline" value={naming} onChange={(e) => setNaming(e.target.value as NoteNaming)}>
            <option value="it">Do Re Mi</option>
            <option value="en">C D E</option>
          </select>
        </label>
        <label className="field">
          <span>Punto di partenza del percorso</span>
          <select className="inline" value={startUnit} onChange={(e) => setStartUnit(Number(e.target.value))}>
            {UNITS.map((u) => (
              <option key={u.unit} value={u.unit - 1}>
                Unità {u.unit} · {u.title}
              </option>
            ))}
          </select>
        </label>
        <label className="choice">
          <input type="checkbox" checked={keySound} onChange={(e) => setKeySound(e.target.checked)} />
          <span>
            Suono dal computer quando premo un tasto MIDI
            <br />
            <span className="small muted">Lascialo spento se senti già la tastiera: eviti il doppio suono.</span>
          </span>
        </label>
      </div>
      <p className="small muted">
        La fascia d’età cambia solo il tono dei testi e la durata proposta, non il livello: quello dipende da come suoni.
        Le lezioni restano tutte accessibili.
      </p>
      <div className="row">
        <button type="submit" className="btn primary">
          Salva le modifiche
        </button>
        <button type="button" className="btn" onClick={() => navigate({ name: 'assessment' })}>
          Rifai la valutazione iniziale
        </button>
        <span role="status" aria-live="polite" className="small">
          {saved ? '✓ Modifiche salvate' : ''}
        </span>
      </div>
    </form>
  );
}

export function Settings() {
  const { profile, profiles, repo, switchProfile, deleteProfile, reload, navigate } = useApp();
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [restoreErrors, setRestoreErrors] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [restoreNote, setRestoreNote] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1>(0);
  const [busy, setBusy] = useState(false);

  if (!profile) return null;

  const doExport = async () => {
    if (!repo) return;
    setExportNote(null);
    try {
      const data = await exportBackup(repo);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportNote(
        `Copia creata: ${plural(data.profiles.length, 'profilo', 'profili')}, ${plural(data.attempts.length, 'risultato', 'risultati')}, ${plural(data.importedPieces.length, 'brano importato', 'brani importati')}.`,
      );
    } catch (err) {
      setExportNote(`Esportazione non riuscita: ${err instanceof Error ? err.message : String(err)}`);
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
      setRestoreErrors([`«${file.name}» è troppo grande per essere una copia di ${APP_INFO.name}.`]);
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
          ? 'Ripristino completato: i dati di questo dispositivo sono stati sostituiti con quelli della copia.'
          : 'Ripristino completato: i dati della copia sono stati aggiunti a quelli già presenti.',
      );
      setPending(null);
    } catch (err) {
      setRestoreErrors([`Ripristino non riuscito: ${err instanceof Error ? err.message : String(err)}`]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <h1>Impostazioni</h1>

      <section className="card" aria-labelledby="set-profile">
        <h2 id="set-profile">Il tuo profilo</h2>
        <ProfileForm key={profile.id} profile={profile} />
      </section>

      <section className="card" aria-labelledby="set-profiles">
        <h2 id="set-profiles">Profili su questo dispositivo</h2>
        <p className="small muted">Ogni profilo ha lezioni, strumenti, brani importati e risultati separati.</p>
        <ul className="list">
          {profiles.map((p) => (
            <li key={p.id} className="spread">
              <span>
                <b>{p.name}</b> <span className="small muted">· {AGE_SHORT[p.ageBand]}</span>
              </span>
              {p.id === profile.id ? (
                <span className="chip ok">Profilo attivo</span>
              ) : (
                <button
                  type="button"
                  className="btn small"
                  aria-label={`Passa a questo profilo: ${p.name}`}
                  onClick={() => void switchProfile(p.id)}
                >
                  Passa a questo profilo
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => navigate({ name: 'onboarding' })}>
          Nuovo profilo
        </button>
      </section>

      <section className="card" aria-labelledby="set-backup">
        <h2 id="set-backup">Copia e ripristino dei dati</h2>
        <p>
          I dati restano su questo dispositivo, nel browser. Nessuna telemetria: l’app non invia nulla a nessun server.
          Per non perderli se cancelli i dati del browser, o per spostarli, salva una copia.
        </p>
        <div className="row">
          <button type="button" className="btn" disabled={!repo} onClick={() => void doExport()}>
            Esporta tutti i dati (file JSON)
          </button>
          <label className="btn" htmlFor="set-restore-file">
            Ripristina da una copia…
          </label>
          <input
            id="set-restore-file"
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(e) => void onBackupFile(e)}
          />
        </div>
        <p className="small muted">
          La copia contiene tutti i profili di questo dispositivo ed è in formato «{APP_INFO.exportFormat}», versione{' '}
          {APP_INFO.schemaVersion}.
        </p>
        <div role="status" aria-live="polite">
          {exportNote && <p className="banner info">{exportNote}</p>}
          {restoreNote && <p className="banner ok">{restoreNote}</p>}
        </div>
        {restoreErrors.length > 0 && (
          <div className="banner error" role="alert">
            <p>
              <b>Il file non può essere ripristinato.</b> Nessun dato è stato modificato.
            </p>
            <ul>
              {restoreErrors.slice(0, 8).map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
            {restoreErrors.length > 8 && <p className="small">…e altri {restoreErrors.length - 8} problemi.</p>}
          </div>
        )}
        {pending && (
          <div className="banner info">
            <p>
              <b>«{pending.fileName}»</b> è una copia valida del {pending.data.exportedAt.slice(0, 10)}:{' '}
              {plural(pending.data.profiles.length, 'profilo', 'profili')} (
              {pending.data.profiles.map((p) => p.name).join(', ')}),{' '}
              {plural(pending.data.instruments.length, 'strumento', 'strumenti')},{' '}
              {plural(pending.data.attempts.length, 'risultato', 'risultati')},{' '}
              {plural(pending.data.importedPieces.length, 'brano importato', 'brani importati')}.
            </p>
            <fieldset className="stack">
              <legend>Come vuoi ripristinare?</legend>
              <label className="choice">
                <input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                <span>
                  <b>Aggiungi ai dati presenti</b>
                  <br />
                  <span className="small muted">
                    I profili della copia si aggiungono; se uno esiste già qui, viene aggiornato con la versione della
                    copia.
                  </span>
                </span>
              </label>
              <label className="choice">
                <input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                <span>
                  <b>Sostituisci tutto</b>
                  <br />
                  <span className="small muted">
                    Cancella tutti i profili e i dati di questo dispositivo e li sostituisce con la copia. Non si può
                    annullare.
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
                {mode === 'replace' ? 'Sostituisci tutti i dati con la copia' : 'Aggiungi i dati della copia'}
              </button>
              <button type="button" className="btn ghost" onClick={() => setPending(null)}>
                Annulla
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="set-delete">
        <h2 id="set-delete">Elimina il profilo</h2>
        <p>
          Elimina «{profile.name}» con le sue lezioni, i suoi strumenti, i brani importati e i risultati. Gli altri
          profili non vengono toccati.
        </p>
        {deleteStep === 0 ? (
          <button type="button" className="btn danger" onClick={() => setDeleteStep(1)}>
            Elimina il profilo «{profile.name}»…
          </button>
        ) : (
          <div className="banner warn" role="alert">
            <p>
              <b>Non si può annullare.</b> Se vuoi conservare i dati, esporta prima una copia qui sopra.
            </p>
            <div className="row">
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  setDeleteStep(0);
                  void deleteProfile(profile.id);
                }}
              >
                Sì, elimina definitivamente «{profile.name}»
              </button>
              <button type="button" className="btn ghost" onClick={() => setDeleteStep(0)}>
                Annulla
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
