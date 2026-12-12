import { describe, expect, it } from 'vitest';
import { WaitEngine } from '../src/engine/wait';
import { buildSteps, stepBounds, loopBeats } from '../src/music/timeline';
import { testPiece } from './fixtures';

const WINDOW = 250;

function engine(hands: 'both' | 'R' | 'L' = 'both') {
  const steps = buildSteps(testPiece(), hands);
  return { steps, eng: new WaitEngine(steps, { chordWindowMs: WINDOW }) };
}

describe('linea temporale del brano di prova', () => {
  it('a mani unite ha un passo per ogni attacco e nessuna pausa (una mano suona sempre)', () => {
    const steps = buildSteps(testPiece());
    expect(steps.map((s) => s.onset)).toEqual([0, 1, 2, 4, 6, 7, 8, 12]);
    expect(steps.map((s) => s.midis)).toEqual([[48, 60], [60], [64], [43, 60, 64, 67], [62], [64], [48, 55, 67], [48]]);
    expect(steps.every((s) => !s.isRest)).toBe(true);
  });

  it('con la sola destra compaiono le pause vere e la nota legata non è un nuovo attacco', () => {
    const steps = buildSteps(testPiece(), 'R');
    expect(steps.map((s) => [s.onset, s.isRest])).toEqual([
      [0, false],
      [1, false],
      [2, false],
      [3, true],
      [4, false],
      [6, false],
      [7, false],
      [8, false],
      [14, true],
    ]);
    // Il Sol di battuta 3 è legato a quello di battuta 4: un solo attacco.
    expect(steps.filter((s) => s.midis.includes(67))).toHaveLength(2); // accordo + nota legata
    expect(steps.find((s) => s.onset === 12)).toBeUndefined();
  });

  it('ogni passo sa a quale mano appartiene ciascuna nota', () => {
    const chord = buildSteps(testPiece())[3];
    expect(chord.hands).toEqual({ 43: 'L', 60: 'R', 64: 'R', 67: 'R' });
  });
});

describe('"Aspetta che suoni"', () => {
  it('una nota sbagliata non fa avanzare', () => {
    const { eng } = engine('R');
    const ev = eng.noteOn(61, 0);
    expect(ev).toEqual([{ type: 'wrong', stepIndex: 0, midi: 61, expected: [60] }]);
    expect(eng.index).toBe(0);
    expect(eng.wrongNotes).toBe(1);
    expect(eng.correctNotes).toBe(0);
  });

  it('una nota corretta fa avanzare', () => {
    const { eng } = engine('R');
    const ev = eng.noteOn(60, 0);
    expect(ev[0]).toMatchObject({ type: 'advance', fromIndex: 0, toIndex: 1 });
    expect(eng.index).toBe(1);
    expect(eng.correctNotes).toBe(1);
  });

  it('un accordo incompleto non fa avanzare', () => {
    const { eng, steps } = engine('R');
    eng.seek(4); // accordo Do-Mi-Sol
    expect(steps[4].midis).toEqual([60, 64, 67]);
    expect(eng.noteOn(60, 1000)[0].type).toBe('progress');
    expect(eng.noteOn(64, 1040)[0]).toMatchObject({ type: 'progress', remaining: [67] });
    expect(eng.index).toBe(4);
    expect(eng.registered()).toEqual([60, 64]);
  });

  it("l'accordo completo entro la finestra fa avanzare", () => {
    const { eng } = engine('R');
    eng.seek(4);
    eng.noteOn(60, 1000);
    eng.noteOn(64, 1040);
    const ev = eng.noteOn(67, 1100);
    expect(ev[0]).toMatchObject({ type: 'advance', fromIndex: 4, toIndex: 5 });
    expect(eng.correctNotes).toBe(3);
  });

  it("le note dell'accordo arrivate fuori finestra non valgono: vanno risuonate insieme", () => {
    const { eng } = engine('R');
    eng.seek(4);
    eng.noteOn(60, 1000);
    eng.noteOn(64, 1100);
    // Il Sol arriva 600 ms dopo il Do: Do e Mi sono scaduti.
    const ev = eng.noteOn(67, 1600);
    expect(ev[0]).toMatchObject({ type: 'progress', remaining: [60, 64] });
    expect(eng.index).toBe(4);
    eng.noteOn(60, 1650);
    expect(eng.noteOn(64, 1700)[0].type).toBe('advance');
  });

  it("una nota sbagliata in mezzo all'accordo lo annulla", () => {
    const { eng } = engine('R');
    eng.seek(4);
    eng.noteOn(60, 1000);
    eng.noteOn(65, 1020); // sbagliata
    expect(eng.registered()).toEqual([]);
    eng.noteOn(64, 1040);
    eng.noteOn(67, 1060);
    expect(eng.index).toBe(4); // manca di nuovo il Do
    expect(eng.noteOn(60, 1080)[0].type).toBe('advance');
  });

  it('i ribattuti richiedono un nuovo Note On', () => {
    const { eng } = engine('R');
    eng.noteOn(60, 0);
    // Il motore riceve solo attacchi: senza un secondo Note On resta sul secondo Do.
    expect(eng.index).toBe(1);
    expect(eng.current?.midis).toEqual([60]);
    eng.noteOn(60, 500);
    expect(eng.index).toBe(2);
  });

  it('una nota tenuta dal passo precedente non vale come attacco del passo successivo', () => {
    // Passo 0 a mani unite: Do3 + Do4. Passo 1: di nuovo Do4. Tenere il Do4 non basta.
    const { eng } = engine('both');
    eng.noteOn(48, 0);
    eng.noteOn(60, 10);
    expect(eng.index).toBe(1);
    expect(eng.registered()).toEqual([]);
  });

  it('le pause non richiedono input e vengono saltate', () => {
    const { eng, steps } = engine('R');
    eng.noteOn(60, 0);
    eng.noteOn(60, 400);
    const ev = eng.noteOn(64, 800); // dopo il Mi c'è una pausa di un quarto
    expect(steps[3].isRest).toBe(true);
    expect(ev[0]).toMatchObject({ type: 'advance', fromIndex: 2, toIndex: 4, restsSkipped: 1 });
  });

  it('la nota legata non richiede un secondo attacco e il brano finisce', () => {
    const { eng } = engine('R');
    const seq: Array<number[]> = [[60], [60], [64], [60, 64, 67], [62], [64], [67]];
    let t = 0;
    let last: ReturnType<typeof eng.noteOn> = [];
    for (const chord of seq) {
      for (const m of chord) last = eng.noteOn(m, (t += 20));
      t += 500;
    }
    expect(last.map((e) => e.type)).toEqual(['advance', 'finished']);
    expect(eng.finished).toBe(true);
    expect(eng.passes).toBe(1);
    expect(eng.correctNotes).toBe(9);
    expect(eng.expectedNotes()).toBe(9);
    expect(eng.wrongNotes).toBe(0);
  });

  it('conta gli errori per battuta', () => {
    const { eng } = engine('R');
    eng.noteOn(61, 0);
    eng.noteOn(60, 100);
    eng.noteOn(60, 200);
    eng.noteOn(64, 300);
    eng.noteOn(59, 400); // sbagliata sull'accordo di battuta 2
    eng.noteOn(58, 500);
    const stats = eng.perMeasure();
    expect(stats[0]).toMatchObject({ measureNumber: 1, wrong: 1, hit: 3, expected: 3 });
    expect(stats[1]).toMatchObject({ measureNumber: 2, wrong: 2, hit: 0, expected: 5 });
  });

  it('loop tra battute: al termine riparte dalla prima battuta del loop', () => {
    const score = testPiece();
    const steps = buildSteps(score, 'R');
    const range = stepBounds(steps, loopBeats(score, { start: 1, end: 1 }))!;
    const eng = new WaitEngine(steps, { chordWindowMs: WINDOW, range, loop: true });
    expect(eng.current?.measureNumber).toBe(2);
    let t = 0;
    for (const m of [60, 64, 67]) eng.noteOn(m, (t += 10));
    eng.noteOn(62, (t += 400));
    const ev = eng.noteOn(64, (t += 400));
    expect(ev.map((e) => e.type)).toEqual(['advance', 'loop']);
    expect(eng.passes).toBe(1);
    expect(eng.finished).toBe(false);
    expect(eng.current?.midis).toEqual([60, 64, 67]);
  });

  it('partendo da una battuta successiva conta come attese solo le note davvero richieste', () => {
    const { eng } = engine('R');
    eng.seek(4); // accordo di battuta 2
    let t = 0;
    for (const chord of [[60, 64, 67], [62], [64], [67]]) {
      for (const m of chord) eng.noteOn(m, (t += 20));
      t += 500;
    }
    expect(eng.finished).toBe(true);
    expect(eng.correctNotes).toBe(6);
    expect(eng.expectedNotes()).toBe(6);
    // La battuta 1, saltata, non compare tra quelle con note attese.
    expect(eng.perMeasure().find((s) => s.measureNumber === 1)).toBeUndefined();
  });

  it('spostarsi a metà giro toglie dal conteggio le note non ancora raggiunte', () => {
    const { eng } = engine('R');
    eng.noteOn(60, 0);
    expect(eng.expectedNotes()).toBe(9);
    eng.seek(7); // Sol di battuta 3
    expect(eng.expectedNotes()).toBe(1);
    eng.noteOn(67, 500);
    expect(eng.finished).toBe(true);
    expect(eng.correctNotes).toBe(2);
    expect(eng.expectedNotes()).toBe(2);
  });

  it('in loop le note attese crescono a ogni giro insieme a quelle suonate', () => {
    const score = testPiece();
    const steps = buildSteps(score, 'R');
    const range = stepBounds(steps, loopBeats(score, { start: 1, end: 1 }))!;
    const eng = new WaitEngine(steps, { chordWindowMs: WINDOW, range, loop: true });
    let t = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const chord of [[60, 64, 67], [62], [64]]) {
        for (const m of chord) eng.noteOn(m, (t += 20));
        t += 500;
      }
    }
    expect(eng.passes).toBe(2);
    expect(eng.correctNotes).toBe(10);
    expect(eng.expectedNotes()).toBe(10);
    // Il terzo giro entra nel conteggio solo quando arriva il suo primo attacco.
    eng.noteOn(60, (t += 20));
    expect(eng.expectedNotes()).toBe(15);
    expect(eng.correctNotes).toBe(10);
  });
});
