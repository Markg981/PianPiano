import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_INFO } from '../src/config';
import { hashToRoute, routeToHash } from '../src/ui/routes';
import type { Route } from '../src/ui/state';

describe('indirizzi delle schermate', () => {
  const routes: Route[] = [
    { name: 'dashboard' },
    { name: 'lessons' },
    { name: 'lesson', id: 'u1-gruppi-neri' },
    { name: 'library' },
    { name: 'practice', pieceId: 'base/hot-cross-buns' },
    { name: 'learn', pieceId: 'importato 1/è' },
    { name: 'review' },
    { name: 'train' },
    { name: 'train', tab: 'ear' },
    { name: 'train', tab: 'accompany', pieceId: 'base/primi-accordi' },
    { name: 'progress' },
    { name: 'instrument' },
    { name: 'settings' },
    { name: 'onboarding' },
    { name: 'assessment' },
  ];

  it('ogni schermata ha un indirizzo suo, da cui si torna alla stessa schermata', () => {
    const hashes = routes.map(routeToHash);
    expect(new Set(hashes).size).toBe(routes.length);
    routes.forEach((r, i) => expect(hashToRoute(hashes[i]), hashes[i]).toEqual(r));
  });

  it('senza indirizzo si apre «Oggi»', () => {
    for (const hash of ['', '#', '#/']) expect(hashToRoute(hash)).toEqual({ name: 'dashboard' });
  });

  it('gli identificatori con barre o accenti restano un solo pezzo dell’indirizzo', () => {
    expect(routeToHash({ name: 'practice', pieceId: 'base/hot-cross-buns' })).toBe('#/brano/base%2Fhot-cross-buns');
  });

  it('il suggerimento di studio non finisce nell’indirizzo', () => {
    expect(routeToHash({ name: 'practice', pieceId: 'x', preset: { bpm: 60 } })).toBe('#/brano/x');
  });

  it('un indirizzo sconosciuto o rotto non corrisponde a nessuna schermata', () => {
    for (const hash of ['#/boh', '#/lezioni/a/b', '#/allenamento/boh', '#/brano', '#/brano/%E0%A4%A', '#/progressi/extra']) {
      expect(hashToRoute(hash), hash).toBeNull();
    }
  });
});

describe('versione', () => {
  it('quella mostrata nell’app è la stessa di package.json', () => {
    // Vitest parte dalla cartella del progetto.
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };
    expect(APP_INFO.version).toBe(pkg.version);
  });
});
