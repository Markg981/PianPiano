import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { MIN_PASSWORD } from '../../account/config';
import { troubleMessage, type Outcome } from '../../account/manager';
import { AccountError, type AdminUser } from '../../account/remote';
import { localeTag, num, plural, tr } from '../../i18n';
import { backupFileName, exportBackup } from '../../storage/backup';
import { download } from '../download';
import { useApp } from '../state';
import { AccountPrivacy } from './About';

const WHEN = new Intl.DateTimeFormat(localeTag(), { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat(localeTag(), { dateStyle: 'medium' });
const megabytes = (bytes: number) => num(Math.round((bytes / 1024 / 1024) * 10) / 10);

/** A che punto è l'account, in una riga: Impostazioni, area dei grandi, schermata dell'account. */
export function AccountSummary() {
  const { account } = useApp();
  if (account.phase === 'loading') return <p className="muted">{tr('Caricamento…')}</p>;
  if (account.phase !== 'in') return <p>{tr('Facoltativo: serve a ritrovare profili e progressi su un altro dispositivo. Senza, l’app funziona allo stesso modo.')}</p>;
  return (
    <p>
      <b>{account.email}</b>{' '}
      <span role="status">
        {account.choice
          ? tr('Manca una scelta per completare il collegamento all’account.')
          : account.syncing
            ? tr('Sincronizzazione in corso…')
            : account.trouble
              ? troubleMessage(account.trouble)
              : account.lastSyncAt
                ? tr('✓ Sincronizzato: {0}.', WHEN.format(account.lastSyncAt))
                : ''}
      </span>
    </p>
  );
}

function PasswordField({ label, value, onChange, fresh, hint }: { label: string; value: string; onChange: (v: string) => void; fresh?: boolean; hint?: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="inline"
        type={shown ? 'text' : 'password'}
        value={value}
        required
        minLength={fresh ? MIN_PASSWORD : undefined}
        maxLength={72}
        autoComplete={fresh ? 'new-password' : 'current-password'}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && (
        <span id={`${id}-hint`} className="small muted">
          {hint}
        </span>
      )}
      <label className="small show-password">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> {tr('Mostra la password')}
      </label>
    </div>
  );
}

/** Modulo con un'azione che può rispondere con una spiegazione. */
function ActionForm({ run, submit, children, danger, extra }: { run: () => Promise<Outcome>; submit: string; children: ReactNode; danger?: boolean; extra?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Outcome>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await run();
    if (!alive.current) return;
    setBusy(false);
    setProblem(answer);
  };
  return (
    <form className="account-form" onSubmit={(e) => void send(e)}>
      {children}
      {problem && (
        <p className="banner error" role="alert">
          {problem}
        </p>
      )}
      <div className="row">
        <button type="submit" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy}>
          {busy ? tr('Un momento…') : submit}
        </button>
        {extra}
      </div>
    </form>
  );
}

type Mode = 'in' | 'up' | 'forgot' | 'sent-up' | 'sent-forgot';

function Entrance() {
  const { account, accountManager } = useApp();
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState(account.email ?? '');
  const [password, setPassword] = useState('');
  const [adult, setAdult] = useState(false);
  const [resent, setResent] = useState<string | null>(null);
  const go = (next: Mode) => {
    setMode(next);
    setPassword('');
    setResent(null);
  };
  const emailField = (
    <label className="field">
      <span>{tr('Email')}</span>
      <input className="inline" type="email" value={email} required autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
    </label>
  );

  if (mode === 'sent-up' || mode === 'sent-forgot')
    return (
      <section className="card" aria-labelledby="acc-sent">
        <h2 id="acc-sent">{tr('Controlla la posta')}</h2>
        <p>
          {mode === 'sent-up'
            ? tr('Se l’indirizzo è libero, abbiamo mandato un messaggio a {0}: apri il link che contiene per confermarlo. Se non arriva, guarda nella posta indesiderata.', email)
            : tr('Se esiste un account per {0}, abbiamo mandato un link per scegliere una password nuova. Aprilo in questo stesso browser.', email)}
        </p>
        <div className="row">
          {mode === 'sent-up' && (
            <button
              type="button"
              className="btn"
              onClick={() => void accountManager.resendConfirmation(email).then((problem) => setResent(problem ?? tr('Messaggio mandato di nuovo.')))}
            >
              {tr('Manda di nuovo')}
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => go('in')}>
            {tr('Torna all’accesso')}
          </button>
        </div>
        <p role="status">{resent}</p>
      </section>
    );

  if (mode === 'up')
    return (
      <section className="card" aria-labelledby="acc-up">
        <h2 id="acc-up">{tr('Crea un account')}</h2>
        <p>{tr('Uno per famiglia, intestato a un adulto: dentro ci stanno i profili di tutti.')}</p>
        <ActionForm
          key="up"
          submit={tr('Crea l’account')}
          run={async () => {
            const { problem, entered } = await accountManager.signUp(email, password);
            if (!problem && !entered) go('sent-up');
            return problem;
          }}
          extra={
            <button type="button" className="btn ghost" onClick={() => go('in')}>
              {tr('Ho già un account')}
            </button>
          }
        >
          {emailField}
          <PasswordField label={tr('Password')} value={password} onChange={setPassword} fresh hint={tr('Almeno {0} caratteri. Va bene anche una frase di più parole.', MIN_PASSWORD)} />
          <label className="choice">
            <input type="checkbox" checked={adult} required onChange={(e) => setAdult(e.target.checked)} />
            <span>{tr('Sono maggiorenne e ho letto come vengono usati i dati, qui sotto. Se aggiungo il profilo di un minore, ne sono il genitore o ho il consenso di chi ne è responsabile.')}</span>
          </label>
        </ActionForm>
        <AccountPrivacy />
      </section>
    );

  if (mode === 'forgot')
    return (
      <section className="card" aria-labelledby="acc-forgot">
        <h2 id="acc-forgot">{tr('Password dimenticata')}</h2>
        <ActionForm
          key="forgot"
          submit={tr('Mandami il link')}
          run={async () => {
            const problem = await accountManager.askNewPassword(email);
            if (!problem) go('sent-forgot');
            return problem;
          }}
          extra={
            <button type="button" className="btn ghost" onClick={() => go('in')}>
              {tr('Annulla')}
            </button>
          }
        >
          {emailField}
        </ActionForm>
      </section>
    );

  return (
    <section className="card" aria-labelledby="acc-in">
      <h2 id="acc-in">{tr('Accedi')}</h2>
      <ActionForm
        key="in"
        submit={tr('Accedi')}
        run={() => accountManager.signIn(email, password)}
        extra={
          <button type="button" className="btn ghost" onClick={() => go('forgot')}>
            {tr('Password dimenticata')}
          </button>
        }
      >
        {emailField}
        <PasswordField label={tr('Password')} value={password} onChange={setPassword} />
      </ActionForm>
      <h3>{tr('Non hai un account?')}</h3>
      <p>{tr('Serve solo a ritrovare profili e progressi su un altro dispositivo. Puoi continuare a suonare anche senza.')}</p>
      <button type="button" className="btn" onClick={() => go('up')}>
        {tr('Crea un account')}
      </button>
    </section>
  );
}

/** Profili nati senza account, o di un altro account: decide la persona, non l'app. */
function Choice({ names }: { names: string[] }) {
  const { accountManager } = useApp();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = (keep: boolean) => {
    setBusy(true);
    void accountManager.decide(keep).finally(() => setBusy(false));
  };
  return (
    <section className="card accent" aria-labelledby="acc-choice">
      <h2 id="acc-choice">{tr('I profili che sono già qui')}</h2>
      <p>{tr('Su questo dispositivo ci sono già: {0}. Che cosa ne facciamo?', names.join(', '))}</p>
      <div className="row">
        <button type="button" className="btn primary" disabled={busy} onClick={() => pick(true)}>
          {tr('Aggiungili al mio account')}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => setSure(true)}>
          {tr('Usa solo quelli dell’account…')}
        </button>
      </div>
      {sure && (
        <div className="banner warn" role="alert">
          <p>
            <b>{tr('I profili di questo dispositivo vengono cancellati.')}</b> {tr('Non si può annullare.')}
          </p>
          <div className="row">
            <button type="button" className="btn danger" disabled={busy} onClick={() => pick(false)}>
              {tr('Sì, cancellali da qui')}
            </button>
            <button type="button" className="btn ghost" onClick={() => setSure(false)}>
              {tr('Annulla')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function NewPassword({ recovery }: { recovery: boolean }) {
  const { accountManager } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <ActionForm
      submit={tr('Cambia la password')}
      run={async () => {
        const problem = await accountManager.changePassword(next, recovery ? null : current);
        if (!problem) {
          setCurrent('');
          setNext('');
        }
        return problem;
      }}
    >
      {!recovery && <PasswordField label={tr('Password di adesso')} value={current} onChange={setCurrent} />}
      <PasswordField label={tr('Password nuova')} value={next} onChange={setNext} fresh hint={tr('Almeno {0} caratteri. Va bene anche una frase di più parole.', MIN_PASSWORD)} />
    </ActionForm>
  );
}

function SignOut() {
  const { accountManager, account } = useApp();
  const [wipe, setWipe] = useState(false);
  const [warning, setWarning] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);
  const leave = (force: boolean) => {
    setBusy(true);
    setWarning(null);
    void accountManager
      .signOut(wipe, force)
      .then(setWarning)
      .finally(() => setBusy(false));
  };
  return (
    <section className="card" aria-labelledby="acc-out">
      <h2 id="acc-out">{tr('Esci da questo dispositivo')}</h2>
      <label className="choice">
        <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
        <span>
          {tr('Cancella anche profili e progressi da qui')}
          <br />
          <span className="small muted">{tr('Per un dispositivo che usano anche altri. Nell’account restano.')}</span>
        </span>
      </label>
      {warning && (
        <div className="banner warn" role="alert">
          <p>{warning}</p>
          <button type="button" className="btn danger" disabled={busy} onClick={() => leave(true)}>
            {tr('Esci e cancella lo stesso')}
          </button>
        </div>
      )}
      <button type="button" className="btn" disabled={busy || account.syncing} onClick={() => leave(false)}>
        {tr('Esci')}
      </button>
    </section>
  );
}

function DeleteAccount() {
  const { accountManager } = useApp();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  return (
    <section className="card" aria-labelledby="acc-del">
      <h2 id="acc-del">{tr('Elimina l’account')}</h2>
      <p>{tr('Cancella dal database l’account e tutto ciò che contiene. I profili restano sui dispositivi dove si trovano adesso, ma non si sincronizzano più.')}</p>
      {!open ? (
        <button type="button" className="btn danger" onClick={() => setOpen(true)}>
          {tr('Elimina l’account…')}
        </button>
      ) : (
        <ActionForm
          danger
          submit={tr('Elimina definitivamente l’account')}
          run={() => accountManager.deleteAccount(password)}
          extra={
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
              {tr('Annulla')}
            </button>
          }
        >
          <p>
            <b>{tr('Non si può annullare.')}</b>
          </p>
          <PasswordField label={tr('Per conferma, la tua password')} value={password} onChange={setPassword} />
        </ActionForm>
      )}
    </section>
  );
}

/** Solo per gli amministratori: il database rifiuta comunque chiunque altro. */
function Users() {
  const { accountManager } = useApp();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; users: AdminUser[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef(0);

  const load = useCallback(async () => {
    const mine = ++token.current;
    try {
      const next = await accountManager.listUsers(search.trim(), offset);
      if (mine !== token.current) return;
      setData(next);
      setProblem(null);
    } catch (e) {
      if (mine === token.current) setProblem(troubleMessage(e instanceof AccountError ? e.trouble : 'server'));
    }
  }, [accountManager, search, offset]);
  useEffect(() => {
    const wait = setTimeout(() => void load(), 300);
    return () => clearTimeout(wait);
  }, [load]);

  const act = (work: Promise<void>) => {
    setBusy(true);
    void work
      .catch((e) => setProblem(e instanceof AccountError ? tr('Operazione non riuscita: {0}', e.message) : tr('Operazione non riuscita: {0}', String(e))))
      .then(load)
      .finally(() => {
        setBusy(false);
        setRemoving(null);
      });
  };

  return (
    <section className="card" aria-labelledby="acc-users">
      <h2 id="acc-users">{tr('Gestione degli utenti')}</h2>
      <p className="small muted">{tr('Si vedono solo i dati dell’account: i nomi dei profili e i progressi restano privati.')}</p>
      <label className="field">
        <span>{tr('Cerca per email')}</span>
        <input
          className="inline"
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
      </label>
      {problem && (
        <p className="banner error" role="alert">
          {problem}
        </p>
      )}
      {data && (
        <>
          <p role="status">{plural(data.total, tr('utente'), tr('utenti'))}</p>
          <ul className="list">
            {data.users.map((u) => (
              <li key={u.id} className="user-row">
                <div>
                  <b>{u.email ?? '—'}</b> {u.admin && <span className="chip ok">{tr('amministratore')}</span>}{' '}
                  {u.blocked && <span className="chip warn">{tr('bloccato')}</span>} {!u.confirmed && <span className="chip warn">{tr('email da confermare')}</span>}
                  <br />
                  <span className="small muted">
                    {tr('Iscritto il {0}.', DAY.format(new Date(u.createdAt)))}{' '}
                    {u.lastSignInAt ? tr('Ultimo accesso: {0}.', DAY.format(new Date(u.lastSignInAt))) : tr('Mai entrato.')}{' '}
                    {plural(u.profiles, tr('profilo'), tr('profili'))}, {megabytes(u.bytes)} MB.
                  </span>
                </div>
                {!u.admin && (
                  <div className="row">
                    <button type="button" className="btn small" disabled={busy} onClick={() => act(accountManager.setBlocked(u.id, !u.blocked))}>
                      {u.blocked ? tr('Sblocca') : tr('Blocca')}
                      <span className="visually-hidden"> {u.email}</span>
                    </button>
                    {removing === u.id ? (
                      <>
                        <button type="button" className="btn small danger" disabled={busy} onClick={() => act(accountManager.deleteUser(u.id))}>
                          {tr('Sì, elimina per sempre')}
                          <span className="visually-hidden"> {u.email}</span>
                        </button>
                        <button type="button" className="btn small ghost" onClick={() => setRemoving(null)}>
                          {tr('Annulla')}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn small danger" disabled={busy} onClick={() => setRemoving(u.id)}>
                        {tr('Elimina…')}
                        <span className="visually-hidden"> {u.email}</span>
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {data.total > 50 && (
            <div className="row">
              <button type="button" className="btn small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>
                {tr('Precedenti')}
              </button>
              <button type="button" className="btn small" disabled={offset + 50 >= data.total} onClick={() => setOffset(offset + 50)}>
                {tr('Successivi')}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Inside() {
  const { account, accountManager, repo, profiles } = useApp();
  const { status } = account;
  const save = async () => {
    if (!repo) return;
    await accountManager.sync();
    download(backupFileName(), JSON.stringify(await exportBackup(repo), null, 2), 'application/json');
  };
  return (
    <>
      {account.choice && <Choice names={account.choice} />}
      <section className="card" aria-labelledby="acc-state">
        <h2 id="acc-state">{tr('Il tuo account')}</h2>
        <AccountSummary />
        {!account.choice && (
          <p>
            {profiles.length > 0 ? tr('Profili: {0}.', profiles.map((p) => p.name).join(', ')) : tr('Non ci sono ancora profili.')}{' '}
            {status && tr('Spazio usato: {0} MB su {1}.', megabytes(status.bytes), megabytes(status.limit))}
          </p>
        )}
        <p className="small muted">{tr('La sincronizzazione parte da sola dopo ogni modifica e quando riapri l’app. Striscia LED, microfono e ritardo restano impostazioni di ogni dispositivo.')}</p>
        <div className="row">
          <button type="button" className="btn" disabled={account.syncing || account.choice !== null} onClick={() => void accountManager.sync()}>
            {tr('Sincronizza adesso')}
          </button>
          <button type="button" className="btn" onClick={() => void save()}>
            {tr('Scarica i miei dati')}
          </button>
        </div>
      </section>
      <section className="card" aria-labelledby="acc-pass">
        <h2 id="acc-pass">{tr('Cambia la password')}</h2>
        <NewPassword recovery={false} />
      </section>
      <SignOut />
      <DeleteAccount />
      {status?.admin && <Users />}
    </>
  );
}

export function Account() {
  const { account, profile, navigate } = useApp();
  if (account.phase === 'off') return <p>{tr('In questa versione gli account non sono attivi.')}</p>;
  return (
    <div className="stack">
      <h1>{tr('Account')}</h1>
      {account.notice && (
        <p className={`banner ${account.notice.kind}`} role="status">
          {account.notice.text}
        </p>
      )}
      {account.phase === 'loading' && <p className="loading">{tr('Caricamento…')}</p>}
      {account.phase === 'out' && (
        <>
          {account.trouble && <p className="banner warn">{troubleMessage(account.trouble)}</p>}
          <Entrance />
        </>
      )}
      {account.phase === 'in' &&
        (account.recovery ? (
          <section className="card accent" aria-labelledby="acc-recover">
            <h2 id="acc-recover">{tr('Scegli una password nuova')}</h2>
            <NewPassword recovery />
          </section>
        ) : (
          <Inside />
        ))}
      {!account.recovery && (
        <button type="button" className="btn" onClick={() => navigate({ name: profile ? 'dashboard' : 'onboarding' })}>
          {profile ? tr('Torna a suonare') : account.phase === 'in' ? tr('Crea il primo profilo') : tr('Continua senza account')}
        </button>
      )}
    </div>
  );
}
