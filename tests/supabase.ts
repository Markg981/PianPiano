import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * Un Postgres vero, dentro Node, con il minimo che Supabase aggiunge di suo (ruoli, auth.users,
 * auth.uid(), permessi predefiniti generosi) e poi `supabase/schema.sql`, lo stesso file che si
 * incolla nel progetto vero.
 */
export async function openAccountDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (
      id uuid primary key default gen_random_uuid(), email text unique, created_at timestamptz not null default now(),
      last_sign_in_at timestamptz, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;`);
  await db.exec(readFileSync('supabase/schema.sql', 'utf8'));
  return db;
}

export async function addUser(db: PGlite, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
  return rows[0].id;
}

/** Esegue una query come farebbe l'API: con il ruolo e l'identità di chi chiama. */
export async function as<T>(db: PGlite, user: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}

const ARGS: Record<string, string[]> = {
  pull_records: ['p_after', 'p_limit'], push_records: ['p_records'], account_status: [], delete_my_account: [],
  admin_list_users: ['p_search', 'p_offset'], admin_set_blocked: ['p_user', 'p_blocked'], admin_delete_user: ['p_user'],
};

/** Chiama una funzione come fa POST /rest/v1/rpc/<nome>. */
export async function rpc<T = unknown>(db: PGlite, user: string | null, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const names = (ARGS[name] ?? []).filter((n) => n in args);
  const values = names.map((n) => (n === 'p_records' ? JSON.stringify(args[n]) : args[n]));
  const list = names.map((n, i) => `${n} => $${i + 1}${n === 'p_records' ? '::jsonb' : ''}`).join(', ');
  return (await as<{ r: T }>(db, user, `select public.${name}(${list}) as r`, values))[0]?.r;
}
