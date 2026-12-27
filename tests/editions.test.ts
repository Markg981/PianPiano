import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScore } from '../src/content/dsl';
import { PIECE_SOURCES } from '../src/content/pieces';
import { writtenScore } from '../src/music/form';

/**
 * I brani d'autore confrontati con l'edizione da cui vengono (Mutopia Project, pubblico dominio).
 * Ogni file di `tests/editions/` elenca le note dell'edizione: [attacco in quarti, durata, altezza MIDI]
 * per ciascuna mano, nell'ordine scritto (i ritornelli una volta sola).
 */
type Note = [number, number, number];
interface Edition {
  ly: string;
  graceNotesOmitted: number;
  /** L'ultima battuta di un estratto può essere allungata per chiudere. */
  lastMeasureFree?: boolean;
  rh: Note[];
  lh: Note[];
  /** Solo per le riduzioni: tutte le note dell'edizione, da cui la riduzione non può uscire. */
  edition?: { rh: Note[]; lh: Note[] };
}

const dir = join(__dirname, 'editions');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const key = (onset: number, midi: number) => `${Math.round(onset * 96)}:${midi}`;

describe('brani d’autore: uguali all’edizione di pubblico dominio', () => {
  it('ogni brano preso da un’edizione ha il suo file di confronto', () => {
    expect(files.length).toBeGreaterThanOrEqual(20);
  });

  for (const file of files) {
    const id = file.replace(/\.json$/, '');
    it(id, () => {
      const edition = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Edition;
      const piece = PIECE_SOURCES.find((p) => p.id === id);
      expect(piece, `manca il brano ${id}`).toBeDefined();
      const score = writtenScore(buildScore(piece!.spec));
      const lastStart = score.measures[score.measures.length - 1].start;
      (['rh', 'lh'] as const).forEach((hand, i) => {
        const mine = new Map<string, number>();
        for (const n of score.notes) {
          if (n.staff === i + 1 && !n.rest && !n.tieStop && n.midi !== undefined) mine.set(key(n.onset, n.midi), n.soundingDuration);
        }
        const wanted = new Map(edition[hand].map(([o, d, m]) => [key(o, m), { o, d }]));
        // Nessuna nota in più e nessuna in meno…
        expect([...mine.keys()].filter((k) => !wanted.has(k)), `${id} ${hand}: note che l'edizione non ha`).toEqual([]);
        expect([...wanted.keys()].filter((k) => !mine.has(k)), `${id} ${hand}: note dell'edizione che mancano`).toEqual([]);
        // …e ognuna dura quanto è scritto.
        const wrong = [...wanted].filter(([k, w]) => Math.abs((mine.get(k) ?? 0) - w.d) > 0.01 && !(edition.lastMeasureFree && w.o >= lastStart - 1e-6));
        expect(wrong.map(([k]) => k), `${id} ${hand}: durate diverse dall'edizione`).toEqual([]);
        // Una riduzione toglie note, non ne inventa.
        if (edition.edition) {
          const all = new Set(edition.edition[hand].map(([o, , m]) => key(o, m)));
          expect([...mine.keys()].filter((k) => !all.has(k))).toEqual([]);
        }
      });
    });
  }
});
