// Avvia il servizio audio. La prima volta crea l'ambiente Python in audio/.venv e installa i pacchetti.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'audio');
const venv = join(dir, '.venv');
const python = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');
const stamp = join(venv, 'pianova-ok');
const run = (cmd, args) => spawnSync(cmd, args, { cwd: dir, stdio: 'inherit' }).status === 0;

function findPython() {
  const list = [];
  if (process.platform === 'win32') for (const v of ['3.12', '3.13', '3.11', '3.10']) list.push(['py', [`-${v}`]]);
  for (const c of ['python3.12', 'python3.13', 'python3.11', 'python3.10', 'python3', 'python']) list.push([c, []]);
  for (const [cmd, pre] of list) {
    const r = spawnSync(cmd, [...pre, '-c', 'import sys;print(sys.version_info[0]*100+sys.version_info[1])'], { encoding: 'utf8' });
    const v = Number(r.stdout);
    if (r.status === 0 && v >= 310 && v <= 313) return [cmd, pre];
  }
  return null;
}

const wanted = createHash('sha256');
for (const f of ['requirements.txt', 'requirements-nodeps.txt']) wanted.update(readFileSync(join(dir, f), 'utf8').replace(/\r/g, ''));
const hash = wanted.digest('hex');

if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== hash) {
  if (!existsSync(python)) {
    const found = findPython();
    if (!found) {
      console.error('Serve Python da 3.10 a 3.13. Su Windows: winget install Python.Python.3.12  poi riapri il terminale e riprova.');
      process.exit(1);
    }
    console.log("Creo l'ambiente Python (solo la prima volta)…");
    if (!run(found[0], [...found[1], '-m', 'venv', venv])) process.exit(1);
  }
  console.log('Installo i pacchetti: è un download grande, può richiedere diversi minuti…');
  const ok =
    run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', 'requirements.txt']) &&
    run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-deps', '-r', 'requirements-nodeps.txt']);
  if (!ok) {
    console.error('Installazione non riuscita: controlla il messaggio qui sopra e rilancia npm run audio.');
    process.exit(1);
  }
  writeFileSync(stamp, hash);
}
console.log('Avvio il servizio audio…');
process.exit(spawnSync(python, process.argv.includes('--test') ? ['-m', 'unittest'] : ['server.py'], { cwd: dir, stdio: 'inherit' }).status ?? 0);
