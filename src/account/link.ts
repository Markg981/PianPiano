/**
 * Ritorno da un link ricevuto per email (conferma dell'indirizzo, password nuova). Supabase riporta
 * alla pagina dell'app con un codice monouso oppure con un errore. Va letto prima che la navigazione
 * dell'app guardi l'indirizzo, e tolto subito dalla barra e dalla cronologia.
 */
export interface MailLink {
  code: string | null;
  error: string | null;
}

export function readMailLink(search: string, hash: string): MailLink | null {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#\/?/, ''));
  const code = query.get('code');
  const error = query.get('error_code') ?? query.get('error') ?? fragment.get('error_code') ?? fragment.get('error');
  if (error) return { code: null, error };
  return code ? { code, error: null } : null;
}

export function takeMailLink(): MailLink | null {
  const found = readMailLink(window.location.search, window.location.hash);
  if (found) window.history.replaceState(null, '', `${window.location.pathname}#/account`);
  return found;
}
