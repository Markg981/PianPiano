import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { openAccountDb, rpc } from '../supabase';

/**
 * Un Supabase in miniatura per le prove nel browser: accesso con email e password, link per email
 * (con il codice PKCE, come quello vero) e funzioni del database eseguite davvero, su Postgres, con
 * `supabase/schema.sql`. Le email non partono: si leggono da /prove/posta.
 */
const PORT = Number(process.env.PORT ?? 54329);
const db = await openAccountDb();
interface User {
  id: string;
  email: string;
  password: string;
  confirmed: boolean;
}
const users = new Map<string, User>();
const tokens = new Map<string, string>();
const refresh = new Map<string, string>();
const codes = new Map<string, { user: User; challenge: string }>();
const mail: Array<{ to: string; kind: string; link: string }> = [];
let down = false;

const publicUser = (u: User) => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.confirmed ? new Date().toISOString() : null,
  app_metadata: { provider: 'email' }, user_metadata: {}, identities: [], created_at: new Date().toISOString(),
});
async function session(u: User) {
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: u.id, role: 'authenticated', exp, jti: randomUUID() })}.firma`;
  const again = randomUUID();
  tokens.set(access, u.id);
  refresh.set(again, u.email);
  await db.query('update auth.users set last_sign_in_at = now() where id = $1', [u.id]);
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: again, user: publicUser(u) };
}
function send(u: User, kind: string, redirect: string, challenge: string) {
  const code = randomUUID();
  codes.set(code, { user: u, challenge });
  mail.push({ to: u.email, kind, link: `${redirect}?code=${code}` });
}
const body = async (req: IncomingMessage) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const answer = (status: number, data: unknown) => {
    res.writeHead(status, {
      'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*', 'X-Supabase-Api-Version': '2024-01-01', 'Access-Control-Expose-Headers': '*',
    });
    res.end(data === undefined ? '' : JSON.stringify(data));
  };
  const fail = (status: number, code: string) => answer(status, { code, message: code });
  void (async () => {
    if (req.method === 'OPTIONS') {
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': '*' });
      return res.end();
    }
    const path = url.pathname;
    if (path === '/prove/posta') return answer(200, mail);
    if (path === '/prove/pronto') return answer(200, true);
    if (path === '/prove/rete') {
      down = url.searchParams.get('giu') === 'si';
      return answer(200, down);
    }
    if (path === '/prove/amministratore') {
      await db.query('insert into pianpiano.admins select id from auth.users where email = $1 on conflict do nothing', [url.searchParams.get('email')]);
      return answer(200, true);
    }
    if (down) return res.destroy();
    if (req.headers.apikey !== 'chiave-di-prova') return fail(401, 'no_api_key');
    const data = await body(req);
    const token = (req.headers.authorization ?? '').replace('Bearer ', '');
    const me = [...users.values()].find((u) => u.id === tokens.get(token));
    const redirect = url.searchParams.get('redirect_to') ?? '';

    if (path === '/auth/v1/signup') {
      if (users.has(data.email)) return answer(200, publicUser({ ...users.get(data.email)!, id: randomUUID() }));
      if (data.password === 'password123') return fail(422, 'weak_password');
      const { rows } = await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [data.email]);
      const user: User = { id: rows[0].id, email: data.email, password: data.password, confirmed: false };
      users.set(user.email, user);
      send(user, 'conferma', redirect, data.code_challenge);
      return answer(200, publicUser(user));
    }
    if (path === '/auth/v1/token') {
      const kind = url.searchParams.get('grant_type');
      if (kind === 'password') {
        const user = users.get(data.email);
        if (!user || user.password !== data.password) return fail(400, 'invalid_credentials');
        if (!user.confirmed) return fail(400, 'email_not_confirmed');
        return answer(200, await session(user));
      }
      if (kind === 'pkce') {
        const found = codes.get(data.auth_code);
        if (!found || createHash('sha256').update(data.code_verifier ?? '').digest('base64url') !== found.challenge) return fail(400, 'bad_code_verifier');
        codes.delete(data.auth_code);
        found.user.confirmed = true;
        await db.query('update auth.users set email_confirmed_at = now() where id = $1', [found.user.id]);
        return answer(200, await session(found.user));
      }
      const user = users.get(refresh.get(data.refresh_token) ?? '');
      return user ? answer(200, await session(user)) : fail(400, 'refresh_token_not_found');
    }
    if (path === '/auth/v1/recover') {
      const user = users.get(data.email);
      if (user) send(user, 'password', redirect, data.code_challenge);
      return answer(200, {});
    }
    if (path === '/auth/v1/resend') return answer(200, {});
    if (!me) return fail(401, 'session_not_found');
    if (path === '/auth/v1/user') {
      if (data.password) me.password = data.password;
      return answer(200, publicUser(me));
    }
    if (path === '/auth/v1/logout') {
      if (url.searchParams.get('scope') !== 'local') for (const [t, id] of tokens) if (id === me.id && t !== token) tokens.delete(t);
      return answer(204, undefined);
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      try {
        const name = path.slice('/rest/v1/rpc/'.length);
        const result = await rpc(db, me.id, name, data);
        if (name === 'delete_my_account') users.delete(me.email);
        if (name === 'admin_delete_user') for (const u of users.values()) if (u.id === data.p_user) users.delete(u.email);
        return answer(200, result ?? null);
      } catch (e) {
        return answer(403, { code: '42501', message: e instanceof Error ? e.message : String(e) });
      }
    }
    return fail(404, 'not_found');
  })().catch((e) => answer(500, { message: String(e) }));
}).listen(PORT, () => console.log(`Supabase di prova su ${PORT}`));
