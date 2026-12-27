import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Uso senza rete, solo nella build di produzione: scrive `sw.js` con l'elenco esatto dei file
 * appena costruiti. In sviluppo (`npm run dev`) non esiste nessun service worker.
 *
 * - La pagina si chiede sempre prima alla rete: una versione nuova si vede subito.
 * - Tutti gli altri file hanno il contenuto nel nome: una volta in memoria non cambiano più.
 * - La versione nuova prende il posto della vecchia quando l'app lo chiede («Aggiorna adesso»)
 *   o quando tutte le schede sono state chiuse.
 */
function serviceWorker(): Plugin {
  return {
    name: 'pianpiano-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((name) => !name.endsWith('.map'));
      const statics = readdirSync('public').filter((name) => !name.startsWith('.'));
      const files = [...new Set([...built, ...statics, 'index.html'])].sort();
      // La versione cambia se cambia anche un solo byte di un file: così la memoria vecchia viene sostituita.
      const hash = createHash('sha256');
      for (const name of files) {
        const item = bundle[name];
        hash.update(name);
        if (item) hash.update(item.type === 'chunk' ? item.code : item.source);
        else if (statics.includes(name)) hash.update(readFileSync(`public/${name}`));
      }
      const version = hash.digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: SERVICE_WORKER.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)) });
    },
  };
}

/**
 * `licenze.txt`: i testi delle licenze di tutto ciò che finisce nella build. Le librerie si
 * ricavano da package.json e dalle loro dipendenze, così l'elenco non può restare indietro.
 */
function licences(): Plugin {
  const text = () => {
    const seen = new Set<string>();
    const parts: string[] = [];
    const add = (title: string, body: string) => parts.push(`${'='.repeat(78)}\n${title}\n${'='.repeat(78)}\n\n${body.trim()}\n`);
    for (const [title, file] of [
      ['Salamander Grand Piano V3', 'src/assets/piano/LICENSE-salamander.txt'],
      ['Instrument Sans', 'src/assets/fonts/LICENSE-instrument-sans.txt'],
      ['WebXR Input Profiles (generic-hand)', 'src/ui/hands3d/LICENSE-hand.md'],
      ['Basic Pitch', 'src/transcribe/browser/LICENSE-basic-pitch.txt'],
    ])
      if (existsSync(file)) add(title, readFileSync(file, 'utf8'));
    const visit = (name: string, from: string) => {
      const nested = `${from}/node_modules/${name}`;
      const dir = existsSync(nested) ? nested : `node_modules/${name}`;
      if (seen.has(dir) || !existsSync(`${dir}/package.json`)) return;
      seen.add(dir);
      const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
      const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
      const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? '');
      add(`${name} ${pkg.version}${license ? ` (${license})` : ''}`, file ? readFileSync(`${dir}/${file}`, 'utf8') : `${license}\n${pkg.homepage ?? ''}`);
      for (const dep of Object.keys(pkg.dependencies ?? {}).sort()) if (!dep.startsWith('@types/')) visit(dep, dir);
    };
    for (const dep of Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies).sort()) visit(dep, '.');
    return parts.join('\n');
  };
  return {
    name: 'pianpiano-licenze',
    configureServer(server) {
      server.middlewares.use('/licenze.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(text());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'licenze.txt', source: text() });
    },
  };
}

const SERVICE_WORKER = `// Generato da vite.config.ts a ogni build: non modificarlo a mano.
const CACHE = 'pianpiano-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => /^(pianpiano|pianova)-/.test(key) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'aggiorna') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  // Servizio audio, Raspberry e ogni altro indirizzo restano fuori: qui passano solo i file dell'app.
  if (new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('index.html', { cacheName: CACHE, ignoreVary: true })));
    return;
  }
  // ignoreVary: alcuni server aggiungono «Vary: Origin», ma questi file sono gli stessi per chiunque.
  event.respondWith(caches.match(request, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(request)));
});
`;

// Web MIDI e microfono richiedono un contesto sicuro: localhost in sviluppo, HTTPS in produzione.
export default defineConfig({
  // Indirizzi relativi: la stessa build funziona alla radice di un sito e in una sottocartella
  // (GitHub Pages pubblica in /PianPiano/).
  base: './',
  plugins: [react(), licences(), serviceWorker()],
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: false,
    // L'ambiente Python del servizio audio ha decine di migliaia di file che non riguardano l'app:
    // tenerli d'occhio rallenta l'avvio e su Linux esaurisce i controlli sui file concessi dal sistema.
    watch: { ignored: ['**/audio/.venv/**', '**/audio/models/**', '**/dist/**'] },
  },
  preview: { host: 'localhost', port: 4173 },
  build: { chunkSizeWarningLimit: 1800 },
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    restoreMocks: true,
  },
});
