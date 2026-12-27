import { describe, expect, it } from 'vitest';
import { buildLibrary, loadPacks, PACK_FORMAT, PACK_VERSION, validateManifest } from '../src/content/packs';
import {
  type Exercise,
  findLesson,
  LESSONS,
  matchesTarget,
  nextLesson,
  targetKeys,
  UNITS,
} from '../src/content/lessons';
import {
  ASSESSMENT_FIND,
  ASSESSMENT_RHYTHM,
  ASSESSMENT_SEQUENCE,
  evaluateAssessment,
} from '../src/content/assessment';
import { buildScore, type PieceSpec } from '../src/content/dsl';
import type { Score } from '../src/music/model';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { buildSteps, countExpectedNotes, midiRangeOf } from '../src/music/timeline';
import { INVALID_XML, testPiece } from './fixtures';

function stepShape(score: Score) {
  return buildSteps(score).map((s) => ({
    onset: s.onset,
    duration: s.duration,
    midis: s.midis,
    isRest: s.isRest,
    measure: s.measureNumber,
  }));
}

const realManifests = import.meta.glob('../src/content/packs/*/manifest.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

const entry = {
  id: 'uno',
  file: 'uno.musicxml',
  title: 'Uno',
  author: 'Autore di prova',
  level: 1,
  skills: ['pause'],
  source: 'Scritto per i test',
  license: 'Uso libero',
  arrangement: 'Originale',
};
const manifest = { format: PACK_FORMAT, version: PACK_VERSION, id: 'prova', name: 'Pacchetto di prova', pieces: [entry] };

describe('pacchetto di base', () => {
  const library = loadPacks();

  it('si carica senza errori e contiene almeno 8 brani', () => {
    expect(library.errors).toEqual([]);
    expect(library.pieces.length).toBeGreaterThanOrEqual(8);
    expect(library.pieces.length).toBe(36);
  });

  it('ogni brano ha id univoco e dati di provenienza completi', () => {
    const ids = library.pieces.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const piece of library.pieces) {
      expect(piece.id.startsWith('base/')).toBe(true);
      for (const field of [piece.title, piece.author, piece.source, piece.license, piece.arrangement]) {
        expect(field.trim().length).toBeGreaterThan(0);
      }
      expect(piece.level).toBeGreaterThanOrEqual(1);
      expect(piece.level).toBeLessThanOrEqual(5);
      expect(piece.origin).toBe('pack');
      expect(piece.format).toBe('musicxml');
    }
  });

  it('ogni brano è davvero suonabile: ha note attese e nessun avviso sulla sequenza', () => {
    for (const piece of library.pieces) {
      const steps = buildSteps(piece.score);
      expect(countExpectedNotes(steps), piece.id).toBeGreaterThan(0);
      expect(piece.score.issues.filter((i) => i.severity === 'sequence'), piece.id).toEqual([]);
      expect(piece.measures, piece.id).toBeGreaterThan(0);
      expect(piece.durationSec, piece.id).toBeGreaterThan(0);
    }
  });

  it('ogni brano entra in una tastiera da 61 tasti (MIDI 36–96)', () => {
    for (const piece of library.pieces) {
      const range = midiRangeOf(piece.score, 'both');
      expect(range, piece.id).not.toBeNull();
      expect(range!.low, piece.id).toBeGreaterThanOrEqual(36);
      expect(range!.high, piece.id).toBeLessThanOrEqual(96);
    }
  });

  it('il brano di prova contiene pausa, nota ribattuta, accordo e legatura di valore', () => {
    const piece = library.pieces.find((p) => p.id === 'base/studio-prova');
    expect(piece).toBeDefined();
    const steps = buildSteps(piece!.score);
    expect(steps.some((s) => s.isRest)).toBe(true);
    expect(steps.some((s) => s.midis.length >= 3)).toBe(true);
    const repeated = steps.some(
      (s, i) => i > 0 && !s.isRest && s.midis.length === 1 && steps[i - 1].midis.length === 1 && steps[i - 1].midis[0] === s.midis[0],
    );
    expect(repeated).toBe(true);
    expect(piece!.score.notes.some((n) => n.tieStart)).toBe(true);
    // La nota legata non genera un secondo attacco.
    const tiedStops = piece!.score.notes.filter((n) => n.tieStop).map((n) => n.id);
    expect(tiedStops.length).toBeGreaterThan(0);
    for (const step of steps) for (const id of step.noteIds) expect(tiedStops).not.toContain(id);
  });

  it('il MusicXML rigenerato dal modello produce gli stessi eventi attesi', () => {
    for (const piece of library.pieces) {
      const again = parseMusicXml(scoreToMusicXml(piece.score));
      expect(stepShape(again), piece.id).toEqual(stepShape(piece.score));
      expect(again.measures.length, piece.id).toBe(piece.score.measures.length);
    }
  });

  it('i brani a due mani dichiarano le mani come verificate, non dedotte', () => {
    const twoHands = library.pieces.filter((p) => p.twoHands);
    expect(twoHands.length).toBeGreaterThan(0);
    for (const piece of twoHands) {
      expect(piece.score.issues.some((i) => i.code === 'hands-assumed'), piece.id).toBe(false);
      for (const staff of piece.score.staves) expect(staff.handSource, piece.id).toBe('explicit');
    }
  });
});

describe('manifesto dei pacchetti', () => {
  it('accetta il manifesto reale del pacchetto di base', () => {
    const all = Object.values(realManifests);
    expect(all.length).toBeGreaterThan(0);
    for (const data of all) expect(validateManifest(data).ok).toBe(true);
  });

  it('accetta un manifesto minimo valido', () => {
    expect(validateManifest(manifest).ok).toBe(true);
  });

  it.each([
    ['non è un oggetto', 'testo'],
    ['è un elenco', [manifest]],
    ['formato sbagliato', { ...manifest, format: 'altro' }],
    ['versione sconosciuta', { ...manifest, version: 99 }],
    ['id del pacchetto non valido', { ...manifest, id: 'Con Spazi' }],
    ['nessun brano', { ...manifest, pieces: [] }],
    ['id del brano duplicato', { ...manifest, pieces: [entry, { ...entry, file: 'due.musicxml' }] }],
    ['file dentro una cartella', { ...manifest, pieces: [{ ...entry, file: '../uno.musicxml' }] }],
    ['estensione non ammessa', { ...manifest, pieces: [{ ...entry, file: 'uno.pdf' }] }],
    ['livello fuori scala', { ...manifest, pieces: [{ ...entry, level: 9 }] }],
    ['licenza mancante', { ...manifest, pieces: [{ ...entry, license: '' }] }],
    ['fonte mancante', { ...manifest, pieces: [{ ...entry, source: undefined }] }],
    ['abilità non testuali', { ...manifest, pieces: [{ ...entry, skills: [1, 2] }] }],
  ])('rifiuta un manifesto quando %s', (_label, input) => {
    const result = validateManifest(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });
});

describe('costruzione della libreria', () => {
  const xml = scoreToMusicXml(testPiece());

  it('carica un pacchetto aggiunto come dati, senza toccare il motore', () => {
    const built = buildLibrary([{ path: './packs/prova/manifest.json', data: manifest }], {
      './packs/prova/uno.musicxml': xml,
    });
    expect(built.errors).toEqual([]);
    expect(built.pieces.map((p) => p.id)).toEqual(['prova/uno']);
    expect(built.pieces[0].twoHands).toBe(true);
    expect(stepShape(built.pieces[0].score)).toEqual(stepShape(testPiece()));
  });

  it('un file mancante produce un messaggio e non blocca gli altri brani', () => {
    const two = { ...manifest, pieces: [entry, { ...entry, id: 'due', file: 'due.musicxml', title: 'Due' }] };
    const built = buildLibrary([{ path: './packs/prova/manifest.json', data: two }], {
      './packs/prova/uno.musicxml': xml,
    });
    expect(built.pieces.map((p) => p.id)).toEqual(['prova/uno']);
    expect(built.errors).toHaveLength(1);
    expect(built.errors[0]).toContain('due.musicxml');
  });

  it('un MusicXML non valido produce un messaggio, non un’eccezione', () => {
    const built = buildLibrary([{ path: './packs/prova/manifest.json', data: manifest }], {
      './packs/prova/uno.musicxml': INVALID_XML,
    });
    expect(built.pieces).toEqual([]);
    expect(built.errors).toHaveLength(1);
    expect(built.errors[0]).toContain('Uno');
  });

  it('rifiuta un manifesto non valido e un id di pacchetto ripetuto', () => {
    const built = buildLibrary(
      [
        { path: './packs/a/manifest.json', data: manifest },
        { path: './packs/b/manifest.json', data: manifest },
        { path: './packs/c/manifest.json', data: { format: 'altro' } },
      ],
      { './packs/a/uno.musicxml': xml, './packs/b/uno.musicxml': xml },
    );
    expect(built.pieces.map((p) => p.id)).toEqual(['prova/uno']);
    expect(built.errors).toHaveLength(2);
  });
});

describe('percorso didattico', () => {
  const specsOf = (exercise: Exercise): PieceSpec[] => (exercise.kind === 'find' ? [] : [exercise.spec]);

  it('ha 32 lezioni con id univoci, in ordine di unità, e copre le 16 unità', () => {
    expect(LESSONS).toHaveLength(32);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    expect(UNITS.map((u) => u.unit)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    for (let i = 1; i < LESSONS.length; i++) expect(LESSONS[i].unit).toBeGreaterThanOrEqual(LESSONS[i - 1].unit);
    for (const unit of UNITS) expect(LESSONS.some((l) => l.unit === unit.unit), `unità ${unit.unit}`).toBe(true);
  });

  it('ogni lezione ha obiettivo, spiegazione, esercizio, verifica e consiglio', () => {
    for (const lesson of LESSONS) {
      expect(lesson.goal.trim().length, lesson.id).toBeGreaterThan(0);
      expect(lesson.explanation.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.advice.trim().length, lesson.id).toBeGreaterThan(0);
      expect(lesson.exercise.intro.trim().length, lesson.id).toBeGreaterThan(0);
      expect(lesson.check.intro.trim().length, lesson.id).toBeGreaterThan(0);
      expect(lesson.minutes, lesson.id).toBeGreaterThan(0);
    }
  });

  it('esempi, esercizi e verifiche si costruiscono e contengono note da suonare', () => {
    for (const lesson of LESSONS) {
      const specs = [...(lesson.example ? [lesson.example] : []), ...specsOf(lesson.exercise), ...specsOf(lesson.check)];
      for (const spec of specs) {
        const score = buildScore(spec);
        const where = `${lesson.id} · ${spec.title}`;
        expect(countExpectedNotes(buildSteps(score)), where).toBeGreaterThan(0);
        expect(score.issues.filter((i) => i.severity === 'sequence'), where).toEqual([]);
        const range = midiRangeOf(score, 'both');
        expect(range!.low, where).toBeGreaterThanOrEqual(36);
        expect(range!.high, where).toBeLessThanOrEqual(96);
        // Ogni esercizio deve poter passare dallo stesso MusicXML usato per lo spartito.
        expect(stepShape(parseMusicXml(scoreToMusicXml(score))), where).toEqual(stepShape(score));
      }
    }
  });

  it('i tasti da trovare esistono su una tastiera da 61 tasti e anche su una da 25', () => {
    for (const lesson of LESSONS) {
      for (const exercise of [lesson.exercise, lesson.check]) {
        if (exercise.kind !== 'find') continue;
        expect(exercise.targets.length, lesson.id).toBeGreaterThan(0);
        for (const target of exercise.targets) {
          expect(targetKeys(target, 36, 96).length, `${lesson.id}: ${target.prompt}`).toBeGreaterThan(0);
          expect(targetKeys(target, 48, 72).length, `${lesson.id}: ${target.prompt}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('i brani consigliati dalle lezioni esistono nella libreria', () => {
    const ids = new Set(loadPacks().pieces.map((p) => p.id));
    const suggested = LESSONS.filter((l) => l.suggestedPieceId).map((l) => l.suggestedPieceId!);
    expect(suggested.length).toBeGreaterThan(0);
    for (const id of suggested) expect(ids.has(id), id).toBe(true);
  });

  it('riconosce un tasto per classe di altezza oppure per nota precisa', () => {
    const anyDo = { prompt: 'Un Do', accept: { pcs: [0] }, hint: '' };
    const middleC = { prompt: 'Do centrale', accept: { midi: 60 }, hint: '' };
    expect(matchesTarget(anyDo, 36)).toBe(true);
    expect(matchesTarget(anyDo, 72)).toBe(true);
    expect(matchesTarget(anyDo, 61)).toBe(false);
    expect(matchesTarget(middleC, 60)).toBe(true);
    expect(matchesTarget(middleC, 72)).toBe(false);
    expect(targetKeys(anyDo, 36, 96)).toEqual([36, 48, 60, 72, 84, 96]);
    expect(targetKeys(middleC, 36, 96)).toEqual([60]);
    expect(targetKeys(middleC, 72, 96)).toEqual([]);
  });

  it('propone la prossima lezione a partire dall’unità scelta', () => {
    expect(nextLesson(0, [])?.id).toBe(LESSONS[0].id);
    const fromThird = nextLesson(2, []);
    expect(fromThird?.unit).toBe(3);

    const firstOfThird = LESSONS.find((l) => l.unit === 3)!;
    expect(nextLesson(2, [firstOfThird.id])?.id).toBe(LESSONS[LESSONS.indexOf(firstOfThird) + 1].id);

    // Finite le unità dalla terza in poi, restano quelle saltate all'inizio.
    const fromThirdOn = LESSONS.filter((l) => l.unit >= 3).map((l) => l.id);
    expect(nextLesson(2, fromThirdOn)?.id).toBe(LESSONS[0].id);

    expect(nextLesson(0, LESSONS.map((l) => l.id))).toBeNull();
    expect(findLesson(LESSONS[3].id)).toBe(LESSONS[3]);
    expect(findLesson('non-esiste')).toBeNull();
  });
});

describe('valutazione iniziale', () => {
  it('le prove si costruiscono e i tasti richiesti esistono', () => {
    expect(countExpectedNotes(buildSteps(buildScore(ASSESSMENT_SEQUENCE)))).toBe(5);
    expect(countExpectedNotes(buildSteps(buildScore(ASSESSMENT_RHYTHM)))).toBe(8);
    expect(ASSESSMENT_FIND).toHaveLength(4);
    for (const target of ASSESSMENT_FIND) expect(targetKeys(target, 36, 96).length).toBeGreaterThan(0);
  });

  it('"Parto da zero" porta all’unità 1 senza prove', () => {
    const outcome = evaluateAssessment({ kind: 'zero', experience: 'reader' }, 1000);
    expect(outcome.suggestedUnit).toBe(1);
    expect(outcome.keysAsked).toBeNull();
    expect(outcome.takenAt).toBe(1000);
    expect(outcome.reason.length).toBeGreaterThan(0);
  });

  it('se la valutazione viene saltata usa solo l’esperienza dichiarata, mai l’età', () => {
    expect(evaluateAssessment({ kind: 'skipped', experience: 'none' }).suggestedUnit).toBe(1);
    expect(evaluateAssessment({ kind: 'skipped', experience: 'some' }).suggestedUnit).toBe(2);
    expect(evaluateAssessment({ kind: 'skipped', experience: 'returning' }).suggestedUnit).toBe(3);
    expect(evaluateAssessment({ kind: 'skipped', experience: 'reader' }).suggestedUnit).toBe(3);
  });

  it('sceglie l’unità in base alle prove e spiega il motivo', () => {
    const base = { kind: 'done' as const, experience: 'none' as const, keysAsked: 4, sequenceTotal: 5, rhythmTotal: 8 };

    const fewKeys = evaluateAssessment({ ...base, keysFound: 2, sequenceCorrect: 5, sequenceWrong: 0, rhythmOnTime: 8 });
    expect(fewKeys.suggestedUnit).toBe(1);
    expect(fewKeys.reason).toContain('2 tasti su 4');

    const sequenceUnfinished = evaluateAssessment({ ...base, keysFound: 4, sequenceCorrect: 3, sequenceWrong: 0, rhythmOnTime: 8 });
    expect(sequenceUnfinished.suggestedUnit).toBe(2);

    const manyWrong = evaluateAssessment({ ...base, keysFound: 4, sequenceCorrect: 5, sequenceWrong: 3, rhythmOnTime: 8 });
    expect(manyWrong.suggestedUnit).toBe(2);
    expect(manyWrong.reason).toContain('3 note sbagliate');

    const unsteady = evaluateAssessment({ ...base, keysFound: 4, sequenceCorrect: 5, sequenceWrong: 1, rhythmOnTime: 3 });
    expect(unsteady.suggestedUnit).toBe(3);
    expect(unsteady.reason).toContain('3 attacchi su 8');

    const solid = evaluateAssessment({ ...base, keysFound: 4, sequenceCorrect: 5, sequenceWrong: 0, rhythmOnTime: 7 });
    expect(solid.suggestedUnit).toBe(4);
    expect(solid.reason.length).toBeGreaterThan(0);
  });

  it('le soglie sono configurabili', () => {
    const input = {
      kind: 'done' as const,
      experience: 'none' as const,
      keysFound: 3,
      keysAsked: 4,
      sequenceCorrect: 5,
      sequenceTotal: 5,
      sequenceWrong: 0,
      rhythmOnTime: 8,
      rhythmTotal: 8,
    };
    expect(evaluateAssessment(input).suggestedUnit).toBe(4);
    const strict = { keysOkRatio: 0.9, sequenceMaxWrong: 2, rhythmOkRatio: 0.6, findTries: 2 } as const;
    expect(evaluateAssessment(input, 0, strict as never).suggestedUnit).toBe(1);
  });
});
