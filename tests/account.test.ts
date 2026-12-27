import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_CONFIG } from '../src/account/config';
import { readMailLink } from '../src/account/link';
import { authMessage, troubleMessage } from '../src/account/manager';
import { canonical, hashText, localKey, rowKey } from '../src/account/merge';
import { callRpc } from '../src/account/remote';
import { hashToRoute, routeToHash } from '../src/ui/routes';

afterEach(() => vi.unstubAllGlobals());

describe('link ricevuti per email', () => {
  it('riconosce il codice e gli errori, e lascia stare gli indirizzi dell’app', () => {
    expect(readMailLink('?code=abc', '')).toEqual({ code: 'abc', error: null });
    expect(readMailLink('?error=access_denied&error_code=otp_expired', '#error=access_denied')).toEqual({ code: null, error: 'otp_expired' });
    expect(readMailLink('', '#error=access_denied&error_code=otp_expired')).toEqual({ code: null, error: 'otp_expired' });
    expect(readMailLink('', '#/lezioni/u1-l1')).toBeNull();
    expect(readMailLink('', '')).toBeNull();
  });

  it('un link con un accesso già pronto dentro viene ignorato', () => {
    // Altrimenti chiunque potrebbe mandare un link che fa entrare nel proprio account.
    expect(readMailLink('', '#access_token=x&refresh_token=y&type=recovery')).toBeNull();
  });
});

describe('chiamate al database', () => {
  const reply = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
  it('traduce ogni rifiuto nel suo motivo', async () => {
    for (const [status, body, trouble] of [
      [403, '{"message":"blocked"}', 'blocked'], [400, '{"message":"quota"}', 'full'], [401, '{"message":"JWT expired"}', 'expired'],
      [403, '{"message":"not_signed_in"}', 'expired'], [403, '{"message":"not_admin"}', 'denied'], [500, 'boom', 'server'],
    ] as const) {
      reply(status, body);
      await expect(callRpc('t', 'x'), body).rejects.toMatchObject({ trouble });
    }
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('rete'))));
    await expect(callRpc('t', 'x')).rejects.toMatchObject({ trouble: 'offline' });
  });

  it('una risposta vuota va bene', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    expect(await callRpc('t', 'x')).toBeNull();
  });
});

describe('dettagli', () => {
  it('nella configurazione c’è solo la chiave pubblica', () => {
    // La chiave segreta aprirebbe i dati di tutti: né in formato nuovo né in quello vecchio.
    expect(ACCOUNT_CONFIG.key).not.toMatch(/^sb_secret_/);
    const middle = ACCOUNT_CONFIG.key.split('.')[1];
    if (middle) expect(Buffer.from(middle, 'base64url').toString()).not.toContain('service_role');
    if (ACCOUNT_CONFIG.url) expect(ACCOUNT_CONFIG.url).toMatch(/^https:\/\//);
  });
  it('l’impronta non dipende dall’ordine e toglie il carattere nullo', () => {
    expect(canonical({ b: 1, a: { d: undefined, c: 'x\u0000y' } })).toBe('{"a":{"c":"xy"},"b":1}');
    expect(hashText('a')).not.toBe(hashText('b'));
  });
  it('le chiavi composte vanno e tornano', () => {
    const key = rowKey('pieceProgress', { profileId: 'p "1"', pieceId: 'base/x' });
    expect(localKey('pieceProgress', key)).toEqual(['p "1"', 'base/x']);
    expect(localKey('profiles', 'p')).toBe('p');
  });
  it('ha il suo indirizzo e messaggi per ogni guasto', () => {
    expect(hashToRoute(routeToHash({ name: 'account' }))).toEqual({ name: 'account' });
    for (const t of ['offline', 'expired', 'blocked', 'full', 'denied', 'server'] as const) expect(troubleMessage(t).length).toBeGreaterThan(20);
    expect(authMessage({ message: '', code: 'invalid_credentials' })).toContain('non corrette');
    expect(authMessage({ message: 'x', name: 'AuthRetryableFetchError' })).toContain('connessione');
  });
});
