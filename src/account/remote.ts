import { ACCOUNT_CONFIG } from './config';
import type { Remote } from './sync';

/** Perché una chiamata all'account non è riuscita. */
export type Trouble = 'offline' | 'expired' | 'blocked' | 'full' | 'denied' | 'server';
export class AccountError extends Error {
  constructor(
    readonly trouble: Trouble,
    detail = '',
  ) {
    super(detail || trouble);
  }
}

const TIMEOUT_MS = 30_000;

/** Chiama una funzione del database (supabase/schema.sql) con l'accesso dell'utente. */
export async function callRpc<T>(token: string, name: string, args: Record<string, unknown> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ACCOUNT_CONFIG.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: ACCOUNT_CONFIG.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AccountError('offline');
  }
  const text = await response.text().catch(() => '');
  if (response.ok) return (text ? JSON.parse(text) : null) as T;
  if (/blocked/.test(text)) throw new AccountError('blocked');
  if (/quota/.test(text)) throw new AccountError('full');
  if (response.status === 401 || /not_signed_in/.test(text)) throw new AccountError('expired');
  if (/not_admin|is_admin/.test(text)) throw new AccountError('denied');
  throw new AccountError('server', `${response.status} ${text.slice(0, 200)}`);
}

export function remoteOf(call: <T>(name: string, args?: Record<string, unknown>) => Promise<T>): Remote {
  return {
    pull: (after) => call('pull_records', { p_after: after }),
    push: (rows) => call('push_records', { p_records: rows }),
  };
}

export interface AdminUser {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  confirmed: boolean;
  blocked: boolean;
  admin: boolean;
  profiles: number;
  bytes: number;
}
export interface AccountStatus {
  admin: boolean;
  blocked: boolean;
  bytes: number;
  limit: number;
}
