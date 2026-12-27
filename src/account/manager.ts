import type { AuthError, GoTrueClient, Session } from '@supabase/auth-js';
import { tr } from '../i18n';
import type { Repository } from '../storage/repository';
import { ACCOUNT_CONFIG, ACCOUNTS_ON, PRIVACY_VERSION } from './config';
import type { MailLink } from './link';
import { AccountError, callRpc, remoteOf, type AccountStatus, type AdminUser, type Trouble } from './remote';
import { forgetSyncState, readSyncState, syncOnce } from './sync';

/**
 * L'account facoltativo: accesso, sincronizzazione e gestione. L'archivio del dispositivo resta la
 * fonte dell'app: qui non si blocca mai nulla di ciò che si sta facendo.
 */
export interface AccountState {
  /** 'off': account non configurati · 'loading' · 'out' · 'in' */
  phase: 'off' | 'loading' | 'out' | 'in';
  email: string | null;
  status: AccountStatus | null;
  syncing: boolean;
  /** Che cosa impedisce la sincronizzazione, se qualcosa la impedisce. */
  trouble: Trouble | null;
  lastSyncAt: number | null;
  /** Nomi dei profili già presenti qui, quando bisogna decidere se unirli all'account. */
  choice: string[] | null;
  /** Aperto dal link «password dimenticata»: manca la password nuova. */
  recovery: boolean;
  /** Avviso da mostrare nella schermata dell'account. */
  notice: { kind: 'ok' | 'warn'; text: string } | null;
}

/** Esito di un'azione: null se è riuscita, altrimenti la spiegazione da mostrare. */
export type Outcome = string | null;

const ACCOUNT_META = 'account';
const STORAGE_KEY = 'pianpiano.accesso';
const AFTER_WRITE_MS = 8_000;
const EVERY_MS = 5 * 60_000;
const START: AccountState = {
  phase: ACCOUNTS_ON ? 'loading' : 'off', email: null, status: null, syncing: false, trouble: null, lastSyncAt: null, choice: null, recovery: false, notice: null,
};

export function authMessage(error: Pick<AuthError, 'message'> & { code?: string; status?: number; name?: string }): string {
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return tr('Non riesco a raggiungere il servizio degli account: controlla la connessione e riprova.');
  switch (error.code) {
    case 'invalid_credentials':
      return tr('Email o password non corrette.');
    case 'email_not_confirmed':
      return tr('Prima conferma l’indirizzo: apri il link che ti abbiamo mandato per email.');
    case 'user_already_exists':
    case 'email_exists':
      return tr('Con questa email c’è già un account: accedi, oppure usa «Password dimenticata».');
    case 'weak_password':
      return tr('Questa password è troppo semplice o compare in elenchi di password rubate: scegline un’altra.');
    case 'same_password':
      return tr('La password nuova è uguale a quella di adesso.');
    case 'signup_disabled':
      return tr('Le iscrizioni sono chiuse: l’account lo può creare solo chi gestisce l’app.');
    case 'user_banned':
      return tr('Questo account è stato bloccato da chi gestisce l’app.');
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return tr('Troppe richieste in poco tempo: aspetta qualche minuto e riprova.');
    case 'email_address_invalid':
    case 'validation_failed':
      return tr('L’indirizzo email non sembra valido.');
    case 'email_address_not_authorized':
      return tr('Il servizio non può ancora mandare email a questo indirizzo: avvisa chi gestisce l’app.');
    default:
      return tr('Qualcosa non ha funzionato: {0}', error.message);
  }
}

export function troubleMessage(trouble: Trouble): string {
  switch (trouble) {
    case 'offline':
      return tr('Senza rete: tutto resta su questo dispositivo e si sincronizza appena torna.');
    case 'expired':
      return tr('L’accesso è scaduto: accedi di nuovo. I dati di questo dispositivo sono al loro posto.');
    case 'blocked':
      return tr('Questo account è stato bloccato da chi gestisce l’app. I dati di questo dispositivo sono al loro posto.');
    case 'full':
      return tr('Lo spazio dell’account è finito: elimina qualche brano importato o registrazione. I dati di questo dispositivo sono al loro posto.');
    default:
      return tr('Sincronizzazione non riuscita: riproverò tra poco. I dati di questo dispositivo sono al loro posto.');
  }
}

export class AccountManager {
  private state = START;
  private readonly listeners = new Set<() => void>();
  private repo: Repository | null = null;
  private refresh: () => Promise<void> = async () => undefined;
  private authLoading: Promise<GoTrueClient> | null = null;
  private user: { id: string; email: string } | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopWatching: (() => void) | null = null;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = (): AccountState => this.state;

  private set(patch: Partial<AccountState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  /* ---- avvio ---- */

  /** `refresh`: ricarica nell'app ciò che la sincronizzazione ha cambiato nell'archivio. */
  async start(repo: Repository, refresh: () => Promise<void>, link: MailLink | null): Promise<void> {
    if (!ACCOUNTS_ON) return;
    this.repo = repo;
    this.refresh = refresh;
    repo.onWrite = () => this.soon();
    const known = await repo.getMeta<{ id: string; email: string }>(ACCOUNT_META);
    // Chi non ha un account non scarica nulla e non contatta nessuno.
    if (!known && !link) return this.set({ phase: 'out' });
    const auth = await this.client();
    if (link) {
      await this.followLink(auth, link);
      if (this.state.phase === 'in') return;
    }
    const { data, error } = await auth.getSession();
    if (data.session) return this.enter(data.session);
    if (error && known) {
      // Accesso da rinnovare ma niente rete: si resta collegati e si riprova più tardi.
      this.user = known;
      this.set({ phase: 'in', email: known.email, trouble: 'offline', lastSyncAt: (await readSyncState(repo))?.lastSyncAt ?? null });
      this.watch();
      return;
    }
    this.set({ phase: 'out', email: known?.email ?? null, trouble: known ? 'expired' : null });
  }

  stop(): void {
    this.stopWatching?.();
    this.stopWatching = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.repo) this.repo.onWrite = null;
    this.repo = null;
  }

  private client(): Promise<GoTrueClient> {
    this.authLoading ??= import('@supabase/auth-js').then(({ AuthClient }) => {
      const auth = new AuthClient({
        url: `${ACCOUNT_CONFIG.url}/auth/v1`,
        headers: { apikey: ACCOUNT_CONFIG.key },
        storageKey: STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        // Il codice nel link vale solo nel browser che l'ha chiesto: nessuno può farti entrare nel suo account.
        flowType: 'pkce',
        detectSessionInUrl: false,
      });
      auth.onAuthStateChange((event) => {
        // Uscita da un'altra scheda, o accesso revocato.
        if (event === 'SIGNED_OUT' && this.state.phase === 'in') {
          this.stopWatching?.();
          this.set({ phase: 'out', status: null, choice: null, trouble: 'expired' });
        }
      });
      return auth;
    });
    // Se la libreria non arriva (rete caduta) si potrà riprovare.
    this.authLoading.catch(() => (this.authLoading = null));
    return this.authLoading;
  }

  private async followLink(auth: GoTrueClient, link: MailLink): Promise<void> {
    if (link.error || !link.code) {
      this.set({ notice: { kind: 'warn', text: tr('Il link è scaduto o è già stato usato: chiedine uno nuovo.') } });
      return;
    }
    const { data, error } = await auth.exchangeCodeForSession(link.code);
    if (error || !data.session) {
      // Aperto in un altro browser: l'indirizzo è comunque confermato, ma qui bisogna entrare con la password.
      this.set({
        notice: {
          kind: 'warn',
          text: tr('Questo browser non è quello da cui è partita la richiesta. Se hai appena confermato l’indirizzo, ora puoi accedere; se vuoi cambiare la password, richiedila da qui.'),
        },
      });
      return;
    }
    const recovery = 'redirectType' in data && data.redirectType === 'recovery';
    this.set({ recovery, notice: recovery ? null : { kind: 'ok', text: tr('Indirizzo confermato: benvenuto!') } });
    await this.enter(data.session);
  }

  private async enter(session: Session): Promise<void> {
    const repo = this.repo;
    if (!repo) return;
    this.user = { id: session.user.id, email: session.user.email ?? '' };
    await repo.setMeta(ACCOUNT_META, this.user);
    const state = await readSyncState(repo);
    const profiles = await repo.listProfiles();
    const mine = state?.userId === this.user.id;
    this.set({
      phase: 'in',
      email: this.user.email,
      trouble: null,
      lastSyncAt: mine ? (state?.lastSyncAt ?? null) : null,
      // Profili nati senza account, o di un altro account: non si caricano senza chiedere.
      choice: !mine && profiles.length > 0 ? profiles.map((p) => p.name) : null,
    });
    this.watch();
    await this.sync();
  }

  private watch(): void {
    this.stopWatching?.();
    const now = () => void this.sync();
    const seen = () => {
      if (document.visibilityState === 'visible' || this.timer) now();
    };
    const every = setInterval(() => document.visibilityState === 'visible' && now(), EVERY_MS);
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', seen);
    this.stopWatching = () => {
      clearInterval(every);
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', seen);
    };
  }

  /* ---- sincronizzazione ---- */

  /** Dopo una scrittura si aspetta un momento: spesso ne arrivano altre. */
  private soon(): void {
    if (this.state.phase !== 'in') return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), AFTER_WRITE_MS);
  }

  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.sync();
      }
    });
    return this.running;
  }

  private async run(): Promise<void> {
    const { repo, user } = this;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!repo || !user || this.state.phase !== 'in' || this.state.choice) return;
    this.set({ syncing: true });
    try {
      const status = await this.call<AccountStatus>('account_status');
      if (status.blocked) {
        this.set({ status });
        throw new AccountError('blocked');
      }
      const work = () => syncOnce(repo, remoteOf((name, args) => this.call(name, args)), user.id);
      // Con due schede aperte sincronizza una alla volta: l'archivio è lo stesso.
      const { changed } = navigator.locks ? await navigator.locks.request('pianpiano-sync', work) : await work();
      if (changed) await this.refresh();
      this.set({ status, trouble: null, lastSyncAt: Date.now() });
    } catch (e) {
      // Archivio chiuso o account cambiato mentre si lavorava: non è un guasto.
      if (this.repo === repo && this.user === user) this.set({ trouble: e instanceof AccountError ? e.trouble : 'server' });
    } finally {
      this.set({ syncing: false });
    }
  }

  private async call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    const auth = await this.client().catch(() => {
      throw new AccountError('offline');
    });
    const { data, error } = await auth.getSession();
    if (!data.session) throw new AccountError(error?.name === 'AuthRetryableFetchError' ? 'offline' : 'expired');
    return callRpc<T>(data.session.access_token, name, args);
  }

  /** Che cosa fare dei profili già presenti: aggiungerli all'account, o tenere solo i suoi. */
  async decide(keep: boolean): Promise<Outcome> {
    const repo = this.repo;
    if (!repo || !this.state.choice) return null;
    await forgetSyncState(repo);
    if (!keep) {
      await repo.clearData();
      await this.refresh();
    }
    this.set({ choice: null });
    await this.sync();
    return this.state.trouble ? troubleMessage(this.state.trouble) : null;
  }

  /* ---- accesso ---- */

  private async withAuth(run: (auth: GoTrueClient) => Promise<Outcome>): Promise<Outcome> {
    this.set({ notice: null });
    try {
      return await run(await this.client());
    } catch (e) {
      if (e instanceof AccountError) return troubleMessage(e.trouble);
      return tr('Non riesco a raggiungere il servizio degli account: controlla la connessione e riprova.');
    }
  }

  private back(): string {
    return `${window.location.origin}${window.location.pathname}`;
  }

  signIn(email: string, password: string): Promise<Outcome> {
    return this.withAuth(async (auth) => {
      const { data, error } = await auth.signInWithPassword({ email: email.trim(), password });
      if (error) return authMessage(error);
      await this.enter(data.session);
      return null;
    });
  }

  /** `true` se si è già dentro, `false` se prima bisogna confermare l'indirizzo. */
  async signUp(email: string, password: string): Promise<{ problem: Outcome; entered: boolean }> {
    let entered = false;
    const problem = await this.withAuth(async (auth) => {
      const { data, error } = await auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: this.back(), data: { privacy: PRIVACY_VERSION, privacyAt: new Date().toISOString() } },
      });
      if (error) return authMessage(error);
      if (data.session) {
        entered = true;
        await this.enter(data.session);
      }
      return null;
    });
    return { problem, entered };
  }

  resendConfirmation(email: string): Promise<Outcome> {
    return this.withAuth(async (auth) => {
      const { error } = await auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: this.back() } });
      return error ? authMessage(error) : null;
    });
  }

  askNewPassword(email: string): Promise<Outcome> {
    return this.withAuth(async (auth) => {
      const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: this.back() });
      return error ? authMessage(error) : null;
    });
  }

  /** Dal link ricevuto per email non serve la password di prima; altrimenti sì. */
  changePassword(next: string, current: string | null): Promise<Outcome> {
    return this.withAuth(async (auth) => {
      if (!this.state.recovery) {
        const wrong = await this.verify(auth, current ?? '');
        if (wrong) return wrong;
      }
      const { error } = await auth.updateUser({ password: next });
      if (error) return authMessage(error);
      // Chi avesse ancora la password vecchia aperta altrove viene fatto uscire.
      await auth.signOut({ scope: 'others' });
      this.set({ recovery: false, notice: { kind: 'ok', text: tr('Password cambiata. Gli altri dispositivi dovranno accedere di nuovo.') } });
      return null;
    });
  }

  private async verify(auth: GoTrueClient, password: string): Promise<Outcome> {
    const { error } = await auth.signInWithPassword({ email: this.user?.email ?? '', password });
    if (!error) return null;
    return error.code === 'invalid_credentials' ? tr('La password di adesso non è corretta.') : authMessage(error);
  }

  /**
   * Esce da questo dispositivo. Con `wipe` toglie anche profili e progressi, ma solo dopo averli
   * portati nell'account: se non ci riesce lo dice, e serve `force` per procedere lo stesso.
   */
  async signOut(wipe: boolean, force = false): Promise<Outcome> {
    const repo = this.repo;
    if (!repo) return null;
    if (this.state.phase === 'in' && !this.state.choice) await this.sync();
    if (wipe && !force && (this.state.trouble || this.state.choice)) {
      return tr('Le ultime modifiche non sono ancora nell’account: se cancelli adesso, vanno perse.');
    }
    this.stopWatching?.();
    this.user = null;
    this.set({ ...START, phase: 'out' });
    await repo.deleteMeta(ACCOUNT_META);
    const auth = await this.client().catch(() => null);
    // «local»: esce solo questo dispositivo, e riesce anche senza rete.
    await auth?.signOut({ scope: 'local' }).catch(() => undefined);
    if (wipe) {
      await forgetSyncState(repo);
      await repo.clearData();
      await this.refresh();
    }
    return null;
  }

  /** Elimina l'account e tutto ciò che contiene. I dati di questo dispositivo restano. */
  deleteAccount(password: string): Promise<Outcome> {
    return this.withAuth(async (auth) => {
      const wrong = await this.verify(auth, password);
      if (wrong) return wrong;
      await this.call('delete_my_account');
      const repo = this.repo;
      this.stopWatching?.();
      this.user = null;
      this.set({ ...START, phase: 'out', notice: { kind: 'ok', text: tr('Account eliminato. I profili di questo dispositivo sono rimasti qui.') } });
      await auth.signOut({ scope: 'local' }).catch(() => undefined);
      if (repo) {
        await repo.deleteMeta(ACCOUNT_META);
        await forgetSyncState(repo);
      }
      return null;
    });
  }

  /* ---- gestione degli utenti ---- */

  listUsers = (search: string, offset: number) => this.call<{ total: number; users: AdminUser[] }>('admin_list_users', { p_search: search, p_offset: offset });
  setBlocked = (id: string, blocked: boolean) => this.call<void>('admin_set_blocked', { p_user: id, p_blocked: blocked });
  deleteUser = (id: string) => this.call<void>('admin_delete_user', { p_user: id });
}
