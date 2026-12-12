/**
 * Genera il pacchetto base (`src/content/packs/base/`) dalle sorgenti in `src/content/pieces.ts`.
 * Uso: `npm run content:build`. I file generati sono versionati: l'app legge solo quelli.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScore } from '../src/content/dsl';
import { PACK_FORMAT, PACK_VERSION, type PackManifest } from '../src/content/packs';
import { PIECE_SOURCES } from '../src/content/pieces';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'src', 'content', 'packs', 'base');

mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(outDir)) {
  if (name.endsWith('.musicxml') || name === 'manifest.json') rmSync(join(outDir, name));
}

const manifest: PackManifest = {
  format: PACK_FORMAT,
  version: PACK_VERSION,
  id: 'base',
  name: 'Pacchetto base',
  description: 'Studi originali e melodie di pubblico dominio in arrangiamenti elementari scritti per Piano Percorso.',
  pieces: [],
};

for (const piece of PIECE_SOURCES) {
  const score = buildScore(piece.spec);
  const file = `${piece.id}.musicxml`;
  writeFileSync(join(outDir, file), scoreToMusicXml(score), 'utf8');
  manifest.pieces.push({
    id: piece.id,
    file,
    title: piece.spec.title,
    author: piece.author,
    level: piece.level,
    skills: piece.skills,
    source: piece.source,
    license: piece.license,
    arrangement: piece.arrangement,
    description: piece.description,
    handsVerified: true,
  });
  console.log(`  ${file}  (${score.measures.length} battute, ${score.notes.filter((n) => !n.rest).length} note)`);
}

writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Pacchetto base: ${manifest.pieces.length} brani scritti in ${outDir}`);
