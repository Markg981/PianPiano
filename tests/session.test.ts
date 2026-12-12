import { describe, expect, it } from 'vitest';
import { PracticeSession } from '../src/engine/session';
import { ManualClock } from '../src/engine/types';
import { quarterPiece, testPiece } from './fixtures';

function waitSession() {
  const clock = new ManualClock();
  const session = new PracticeSession(testPiece(), { clock, mode: 'wait', hands: 'R' });
  return { clock, session };
}

function timedSession() {
  const clock = new ManualClock();
  const session = new PracticeSession(quarterPiece(), { clock, mode: 'timed', countInBeats: 4 });
  return { clock, session };
}

describe('sessione di pratica: cambio di guida', () => {
  it('cambiare guida non altera posizione, loop, tempo né conteggi ("Aspetta che suoni")', () => {
    const { clock, session } = waitSession();
    session.setLoop({ start: 0, end: 1 });
    session.setBpm(72);
    session.handleNoteOn(60);
    clock.advance(400);
    session.handleNoteOn(61); // sbagliata
    clock.advance(400);
    session.handleNoteOn(60);

    const before = session.getSnapshot();
    const resultBefore = session.result();
    expect(before.view).toBe('both');
    expect(before.stepIndex).toBe(2);

    for (const view of ['keys', 'score', 'both', 'score'] as const) {
      session.setView(view);
      const after = session.getSnapshot();
      expect(after.view).toBe(view);
      expect(after.stepIndex).toBe(before.stepIndex);
      expect(after.step?.id).toBe(before.step?.id);
      expect(after.positionBeat).toBe(before.positionBeat);
      expect(after.loop).toEqual({ start: 0, end: 1 });
      expect(after.bpm).toBe(72);
      expect(after.status).toBe(before.status);
      expect(after.wrongNotes).toBe(1);
    }
    expect(session.result()).toMatchObject({
      correctNotes: resultBefore!.correctNotes,
      wrongNotes: resultBefore!.wrongNotes,
      bpm: 72,
      loop: { start: 0, end: 1 },
    });
  });

  it('cambiare guida durante "A tempo" non ferma né sposta la linea temporale', () => {
    const { clock, session } = timedSession();
    session.setLoop({ start: 1, end: 2 });
    session.start();
    clock.advance(4000 + 1500);
    session.tick();
    const before = session.getSnapshot();
    const liveBefore = session.livePositionBeat();
    expect(before.status).toBe('running');
    expect(liveBefore).toBeCloseTo(5.5);

    session.setView('score');
    const after = session.getSnapshot();
    expect(after.status).toBe('running');
    expect(session.livePositionBeat()).toBe(liveBefore);
    expect(after.stepIndex).toBe(before.stepIndex);
    expect(after.loop).toEqual({ start: 1, end: 2 });
    expect(after.bpm).toBe(before.bpm);
  });

  it('tastiera guidata e cursore leggono lo stesso evento', () => {
    const { session } = waitSession();
    const seen: Array<{ onset: number; keys: number[]; cursorNotes: string[] }> = [];
    const record = () => {
      const s = session.getSnapshot().step;
      if (s) seen.push({ onset: s.onset, keys: s.midis, cursorNotes: s.noteIds });
    };
    record();
    for (const m of [60, 60, 64]) {
      session.handleNoteOn(m);
      record();
    }
    // Stessa posizione musicale per i tasti da illuminare e per le note sotto il cursore.
    const notes = session.score.notes;
    for (const ev of seen) {
      const under = notes.filter((n) => ev.cursorNotes.includes(n.id));
      expect(under.every((n) => n.onset === ev.onset)).toBe(true);
      expect(under.map((n) => n.midi).sort()).toEqual([...ev.keys].sort());
    }
    expect(seen.map((e) => e.onset)).toEqual([0, 1, 2, 4]);
  });
});

describe('sessione di pratica: posizione, loop e ripresa', () => {
  it('cambiare mani mantiene la posizione musicale', () => {
    const { session } = waitSession();
    for (const m of [60, 60, 64]) session.handleNoteOn(m);
    expect(session.getSnapshot().measureNumber).toBe(2);
    session.setHands('L');
    const snap = session.getSnapshot();
    expect(snap.hands).toBe('L');
    expect(snap.positionBeat).toBe(4);
    expect(snap.step?.midis).toEqual([43]);
  });

  it('"parti dalla battuta" sposta il punto di partenza', () => {
    const { session } = waitSession();
    session.seekMeasure(2);
    expect(session.getSnapshot()).toMatchObject({ measureNumber: 3, positionBeat: 8 });
    expect(session.getSnapshot().step?.midis).toEqual([67]);
  });

  it('loop in "Aspetta che suoni": finita la battuta si riparte dal suo inizio', () => {
    const { session } = waitSession();
    session.setLoop({ start: 0, end: 0 });
    for (const m of [60, 60, 64]) session.handleNoteOn(m);
    const snap = session.getSnapshot();
    expect(snap.status).toBe('running');
    expect(snap.passes).toBe(1);
    expect(snap.positionBeat).toBe(0);
    expect(snap.step?.midis).toEqual([60]);
  });

  it('senza loop il brano termina e produce un risultato', () => {
    const { clock, session } = waitSession();
    // Le tre note dell'accordo arrivano insieme (entro la finestra di 250 ms).
    for (const group of [[60], [60], [64], [60, 64, 67], [62], [64], [67]]) {
      clock.advance(300);
      for (const m of group) session.handleNoteOn(m);
    }
    expect(session.getSnapshot().status).toBe('finished');
    const r = session.result()!;
    expect(r).toMatchObject({ mode: 'wait', completed: true, correctNotes: 9, wrongNotes: 0, expectedNotes: 9, demo: false });
    expect(r.durationMs).toBe(1800);
    expect(r.passages).toEqual([]);
  });

  it('partire da una battuta successiva non vale come brano completato e non gonfia le note attese', () => {
    const { clock, session } = waitSession();
    session.seekMeasure(1); // battuta 2
    for (const group of [[60, 64, 67], [62], [64], [67]]) {
      clock.advance(300);
      for (const m of group) session.handleNoteOn(m);
    }
    expect(session.getSnapshot().status).toBe('finished');
    const r = session.result()!;
    expect(r).toMatchObject({ completed: false, startMeasureNumber: 2, passes: 1, correctNotes: 6, expectedNotes: 6, wrongNotes: 0 });
    expect(r.passages).toEqual([]);
  });

  it('partendo dall\'inizio il risultato non riporta una battuta di partenza', () => {
    const { session } = waitSession();
    session.handleNoteOn(60);
    expect(session.result()!.startMeasureNumber).toBeUndefined();
  });

  it('in loop, dopo un primo giro parziale serve un giro intero per risultare completato', () => {
    const { clock, session } = waitSession();
    session.setLoop({ start: 0, end: 1 });
    session.seekMeasure(1);
    const play = (groups: number[][]) => {
      for (const group of groups) {
        clock.advance(300);
        for (const m of group) session.handleNoteOn(m);
      }
    };
    play([[60, 64, 67], [62], [64]]); // giro parziale: solo battuta 2
    expect(session.result()).toMatchObject({ completed: false, passes: 1, correctNotes: 5, expectedNotes: 5 });
    play([[60], [60], [64], [60, 64, 67], [62], [64]]); // giro intero: battute 1–2
    expect(session.result()).toMatchObject({ completed: true, passes: 2, correctNotes: 13, expectedNotes: 13 });
  });

  it('"A tempo": partendo da una battuta successiva si contano solo le note da lì in poi', () => {
    const { clock, session } = timedSession();
    session.seekMeasure(1); // battuta 2 = battito 4
    session.start();
    clock.set(4000);
    session.handleNoteOn(67);
    clock.set(40000);
    session.tick();
    expect(session.getSnapshot().status).toBe('finished');
    expect(session.result()).toMatchObject({ completed: false, startMeasureNumber: 2, expectedNotes: 9, correctNotes: 1, missed: 8 });
  });

  it('le note suonate dalla tastiera virtuale marcano il tentativo come demo', () => {
    const { session } = waitSession();
    session.handleNoteOn(60, undefined, 'demo');
    expect(session.result()?.demo).toBe(true);
  });

  it('"A tempo": pausa e ripresa ripartono dall\'inizio della battuta, dentro il loop', () => {
    const { clock, session } = timedSession();
    session.setLoop({ start: 1, end: 2 }); // battute 2–3 = battiti 4–12
    session.start();
    expect(session.getSnapshot()).toMatchObject({ status: 'countin', countIn: 4, positionBeat: 4 });
    clock.advance(4000);
    session.tick();
    expect(session.getSnapshot().status).toBe('running');

    clock.advance(5500); // battito 9,5: metà della battuta 3
    session.tick();
    expect(session.getSnapshot().measureNumber).toBe(3);
    session.pause();
    expect(session.getSnapshot()).toMatchObject({ status: 'paused', pauseReason: 'user' });
    expect(session.getSnapshot().positionBeat).toBeCloseTo(9.5);

    clock.advance(60000); // una lunga pausa non sposta nulla
    session.resume();
    const snap = session.getSnapshot();
    expect(snap).toMatchObject({ status: 'countin', countIn: 4, positionBeat: 8, measureNumber: 3 });
    expect(snap.loop).toEqual({ start: 1, end: 2 });

    clock.advance(4000 + 4000 + 100); // conteggio + battuta 3 → il loop riparte dalla battuta 2
    session.tick();
    expect(session.getSnapshot().passes).toBe(1);
    expect(session.livePositionBeat()).toBeCloseTo(4.1);
    expect(session.getSnapshot().measureNumber).toBe(2);
  });

  it('"A tempo": il risultato distingue note giuste, omissioni, note in più e attacchi fuori tempo', () => {
    const { clock, session } = timedSession();
    session.start();
    clock.set(4000);
    session.handleNoteOn(60);
    clock.set(5000 - 160);
    session.handleNoteOn(62); // in anticipo
    clock.set(6000);
    session.handleNoteOn(63); // nota in più (il Mi resta un'omissione)
    clock.set(40000);
    session.tick();
    expect(session.getSnapshot().status).toBe('finished');
    const r = session.result()!;
    expect(r).toMatchObject({ mode: 'timed', expectedNotes: 13, correctNotes: 2, onTime: 1, early: 1, late: 0, missed: 11, wrongNotes: 1 });
    expect(r.passages.length).toBeGreaterThan(0);
    expect(r.passages.length).toBeLessThanOrEqual(3);
  });
});

describe('sessione di pratica: disconnessione', () => {
  it('"Aspetta che suoni": pausa, posizione conservata, note ignorate finché non si riprende', () => {
    const { session } = waitSession();
    for (const m of [60, 60]) session.handleNoteOn(m);
    session.handleDisconnect();
    const paused = session.getSnapshot();
    expect(paused).toMatchObject({ status: 'paused', pauseReason: 'disconnected', stepIndex: 2, positionBeat: 2 });

    session.handleNoteOn(64);
    expect(session.getSnapshot().stepIndex).toBe(2);

    session.resume();
    session.handleNoteOn(64);
    expect(session.getSnapshot().stepIndex).toBe(4); // pausa saltata, si è sull'accordo
    expect(session.result()).toMatchObject({ correctNotes: 3, wrongNotes: 0 });
  });

  it('"A tempo": pausa con posizione conservata e nessuna omissione fantasma', () => {
    const { clock, session } = timedSession();
    session.start();
    clock.set(4000);
    session.handleNoteOn(60);
    clock.set(5200);
    session.tick();
    session.handleDisconnect();
    expect(session.getSnapshot()).toMatchObject({ status: 'paused', pauseReason: 'disconnected' });
    expect(session.getSnapshot().positionBeat).toBeCloseTo(1.2);
    clock.set(90000);
    session.tick();
    expect(session.getSnapshot().positionBeat).toBeCloseTo(1.2);
    // Il Re (battito 1) non era ancora scaduto alla disconnessione: non è un'omissione.
    expect(session.result()).toMatchObject({ correctNotes: 1, missed: 0 });
  });
});
