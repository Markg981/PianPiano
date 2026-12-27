// @vitest-environment node
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, openAccountDb, rpc } from './supabase';

type Push = { before: number; results: Array<{ store: string; key: string; ok: boolean; rev: number | null }> };
type Pull = { records: Array<{ store: string; key: string; data: Record<string, unknown> | null; deleted: boolean; rev: number }>; more: boolean };

let db: PGlite;
let anna: string;
let bruno: string;
let capo: string;
const profile = (key: string, extra = {}) => ({ store: 'profiles', key, base: 0, data: { id: key, ...extra } });
const push = (user: string, ...records: unknown[]) => rpc<Push>(db, user, 'push_records', { p_records: records });
const pull = (user: string, after = 0, limit = 500) => rpc<Pull>(db, user, 'pull_records', { p_after: after, p_limit: limit });

beforeAll(async () => {
  db = await openAccountDb();
  anna = await addUser(db, 'anna@esempio.it');
  bruno = await addUser(db, 'bruno@esempio.it');
  capo = await addUser(db, 'capo@esempio.it');
  await db.query('insert into pianpiano.admins values ($1)', [capo]);
}, 60_000);

describe('regole di sicurezza del database', () => {
  it('ogni account vede solo i suoi dati', async () => {
    await push(anna, profile('p1', { name: 'Figlia di Anna' }));
    expect((await pull(bruno)).records).toEqual([]);
    expect((await pull(anna)).records[0].data).toEqual({ id: 'p1', name: 'Figlia di Anna' });
    // Stesso identificatore in un altro account: due righe distinte, nessuno tocca l'altro.
    await push(bruno, profile('p1', { name: 'Altro' }));
    expect((await pull(anna)).records[0].data?.name).toBe('Figlia di Anna');
  });

  it('le tabelle non si leggono e non si scrivono direttamente, nemmeno le proprie', async () => {
    for (const user of [null, anna, capo]) {
      for (const sql of [
        'select * from public.records', "update public.records set data = '{}'", 'delete from public.records',
        `insert into public.records values ('${bruno}', 'profiles', 'x', '{}', false, 1, 1, now())`,
        'select * from auth.users', 'select * from pianpiano.admins', `insert into pianpiano.admins values ('${anna}')`, 'delete from pianpiano.blocked',
        `select pianpiano.is_admin('${anna}')`, "select nextval('pianpiano.rev')",
      ])
        await expect(as(db, user, sql), `${user ?? 'anon'}: ${sql}`).rejects.toThrow(/permission denied/);
    }
  });

  it('senza accesso non si chiama nessuna funzione', async () => {
    for (const [name, args] of [
      ['pull_records', {}], ['push_records', { p_records: [] }], ['account_status', {}], ['delete_my_account', {}],
      ['admin_list_users', {}], ['admin_set_blocked', { p_user: anna, p_blocked: true }], ['admin_delete_user', { p_user: anna }],
    ] as const)
      await expect(rpc(db, null, name, args), name).rejects.toThrow(/permission denied/);
  });

  it('ogni funzione del file ha il percorso di ricerca bloccato', () => {
    const sql = readFileSync('supabase/schema.sql', 'utf8');
    const functions = [...sql.matchAll(/create or replace function (\S+)\([\s\S]*?as \$\$/g)];
    expect(functions.length).toBeGreaterThan(10);
    for (const f of functions) expect(f[0], f[1]).toContain("set search_path = ''");
  });

  it('solo un amministratore gestisce gli utenti', async () => {
    for (const [name, args] of [['admin_list_users', {}], ['admin_set_blocked', { p_user: bruno, p_blocked: true }], ['admin_delete_user', { p_user: bruno }]] as const)
      await expect(rpc(db, anna, name, args), name).rejects.toThrow(/not_admin/);
    const list = await rpc<{ total: number; users: Array<Record<string, unknown>> }>(db, capo, 'admin_list_users', { p_search: 'ANNA' });
    expect(list.total).toBe(1);
    expect(list.users[0]).toMatchObject({ email: 'anna@esempio.it', profiles: 1, blocked: false, admin: false });
    expect(JSON.stringify(list)).not.toContain('Figlia');
    // «%» e «_» si cercano alla lettera.
    expect((await rpc<{ total: number }>(db, capo, 'admin_list_users', { p_search: '%' })).total).toBe(0);
    await expect(rpc(db, capo, 'admin_delete_user', { p_user: capo })).rejects.toThrow(/is_admin/);
    await expect(rpc(db, capo, 'admin_set_blocked', { p_user: capo, p_blocked: true })).rejects.toThrow(/is_admin/);
  });

  it('un account bloccato non legge e non scrive, ma si può eliminare', async () => {
    const carla = await addUser(db, 'carla@esempio.it');
    await push(carla, profile('c'));
    await rpc(db, capo, 'admin_set_blocked', { p_user: carla, p_blocked: true });
    await expect(pull(carla)).rejects.toThrow(/blocked/);
    await expect(push(carla, profile('d'))).rejects.toThrow(/blocked/);
    expect(await rpc(db, carla, 'account_status')).toMatchObject({ blocked: true, admin: false });
    await rpc(db, capo, 'admin_set_blocked', { p_user: carla, p_blocked: false });
    expect((await pull(carla)).records).toHaveLength(1);
    await rpc(db, capo, 'admin_set_blocked', { p_user: carla, p_blocked: true });
    await rpc(db, carla, 'delete_my_account');
    expect((await db.query('select 1 from public.records where user_id = $1', [carla])).rows).toEqual([]);
    expect((await db.query('select 1 from pianpiano.blocked where user_id = $1', [carla])).rows).toEqual([]);
    // L'accesso ancora valido di un account eliminato non serve più a nulla.
    await expect(push(carla, profile('e'))).rejects.toThrow(/not_signed_in/);
  });
});

describe('versioni', () => {
  it('chi parte da una versione superata viene rifiutato, gli altri passano', async () => {
    const u = await addUser(db, 'versioni@esempio.it');
    const first = (await push(u, profile('a', { v: 1 }))).results[0];
    const second = (await push(u, { ...profile('a', { v: 2 }), base: first.rev })).results[0];
    expect(second.ok).toBe(true);
    const late = await push(u, { ...profile('a', { v: 'vecchio' }), base: first.rev }, profile('b'));
    expect(late.results.map((r) => r.ok)).toEqual([false, true]);
    expect((await pull(u)).records.find((r) => r.key === 'a')?.data).toEqual({ id: 'a', v: 2 });
  });

  it('un’eliminazione lascia il segno, e dopo si può ricreare', async () => {
    const u = await addUser(db, 'elimina@esempio.it');
    const { rev } = (await push(u, profile('a'))).results[0];
    await push(u, { store: 'profiles', key: 'a', base: rev, deleted: true });
    expect((await pull(u, rev ?? 0)).records).toMatchObject([{ key: 'a', deleted: true, data: null }]);
    expect((await push(u, { ...profile('a', { v: 9 }), base: rev })).results[0].ok).toBe(false);
    expect((await push(u, profile('a', { v: 9 }))).results[0].ok).toBe(true);
  });

  it('si legge a pagine, senza salti e senza ripetizioni', async () => {
    const u = await addUser(db, 'pagine@esempio.it');
    await push(u, ...Array.from({ length: 12 }, (_, i) => profile(`k${i}`)));
    const seen: string[] = [];
    let after = 0;
    for (let more = true; more; ) {
      const page = await pull(u, after, 5);
      seen.push(...page.records.map((r) => r.key));
      after = page.records.at(-1)?.rev ?? after;
      more = page.more;
    }
    expect(seen).toEqual(Array.from({ length: 12 }, (_, i) => `k${i}`));
  });

  it('righe grandi: ogni risposta resta piccola ma va sempre avanti', async () => {
    const u = await addUser(db, 'grandi@esempio.it');
    for (let i = 0; i < 4; i++) await push(u, profile(`g${i}`, { t: 'x'.repeat(1_500_000) }));
    const page = await pull(u);
    expect(page.records.length).toBeGreaterThanOrEqual(1);
    expect(page.records.length).toBeLessThan(4);
    expect(page.more).toBe(true);
  });

  it('oltre lo spazio concesso rifiuta tutto il gruppo; richieste malformate rifiutate', async () => {
    const u = await addUser(db, 'pieno@esempio.it');
    const big = Array.from({ length: 6 }, (_, i) => profile(`f${i}`, { t: 'y'.repeat(4_500_000) }));
    await expect(push(u, ...big)).rejects.toThrow(/quota/);
    expect((await pull(u)).records).toEqual([]);
    await expect(push(u, { store: 'altro', key: 'a', base: 0, data: {} })).rejects.toThrow();
    await expect(push(u, { store: 'profiles', key: 'a', base: 0, data: [1] })).rejects.toThrow(/bad_request/);
    await expect(rpc(db, u, 'push_records', { p_records: { a: 1 } })).rejects.toThrow(/bad_request/);
  });

  it('il file si può rilanciare senza perdere dati', async () => {
    await db.exec(readFileSync('supabase/schema.sql', 'utf8'));
    expect((await pull(anna)).records).toHaveLength(1);
  });
});
