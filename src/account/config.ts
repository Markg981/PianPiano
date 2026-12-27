/**
 * Il progetto Supabase degli account facoltativi. Sono valori pubblici: il browser di chiunque li
 * vede, e a proteggere i dati sono le regole del database (supabase/schema.sql). La chiave
 * segreta («secret» o «service_role») non va mai messa qui né altrove nell'app.
 *
 * Finché indirizzo e chiave sono vuoti l'app non mostra nulla degli account e funziona come sempre.
 */
const PROJECT = {
  /** Per esempio 'https://abcdefgh.supabase.co' */
  url: 'https://jguxenotnzartrluguef.supabase.co',
  /** Chiave pubblica: «Publishable key» (sb_publishable_…) oppure la vecchia «anon». */
  key: 'sb_publishable_RdKd-b-MRI31uH3KROOa9Q_8_DDaO-K',
  /** Chi gestisce gli account e dove scrivergli: compare nell'informativa. */
  owner: '',
  contact: '',
};

const env = import.meta.env as unknown as Record<string, string | undefined>;

export const ACCOUNT_CONFIG = {
  url: (env.VITE_SUPABASE_URL || PROJECT.url).replace(/\/+$/, ''),
  key: env.VITE_SUPABASE_KEY || PROJECT.key,
  owner: env.VITE_ACCOUNT_OWNER || PROJECT.owner,
  contact: env.VITE_ACCOUNT_CONTACT || PROJECT.contact,
};

export const ACCOUNTS_ON = ACCOUNT_CONFIG.url !== '' && ACCOUNT_CONFIG.key !== '';

/** Da cambiare quando cambia il senso dell'informativa: si registra quale versione è stata accettata. */
export const PRIVACY_VERSION = '2026-12';
export const MIN_PASSWORD = 10;
