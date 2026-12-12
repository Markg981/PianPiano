import { describe, expect, it } from 'vitest';
import { midiToFrequency, previewEvents } from '../src/audio/synth';
import { buildScore } from '../src/content/dsl';
import { clickUnit, isAccent } from '../src/engine/metronome';
import { buildSteps } from '../src/music/timeline';
import { transposeScore } from '../src/music/transpose';
import { cursorIndexForBeat, cursorMoves, unmatchedBeats } from '../src/score/cursor';
import { quarterPiece, testPiece } from './fixtures';

describe('cursore dello spartito', () => {
  // Fermate del cursore come le espone il motore di rendering: una per ogni attacco o pausa.
  const stops = [0, 1, 2, 3, 4, 6, 7, 8, 12, 14];

  it('trova la fermata che corrisponde a un battito', () => {
    expect(cursorIndexForBeat(stops, 0)).toBe(0);
    expect(cursorIndexForBeat(stops, 2)).toBe(2);
    expect(cursorIndexForBeat(stops, 4)).toBe(4);
    // Tra due fermate resta sull'ultima già raggiunta.
    expect(cursorIndexForBeat(stops, 5)).toBe(4);
    expect(cursorIndexForBeat(stops, 11.5)).toBe(7);
    expect(cursorIndexForBeat(stops, 99)).toBe(stops.length - 1);
    // Prima dell'inizio (conteggio) resta sulla prima.
    expect(cursorIndexForBeat(stops, -2)).toBe(0);
    // Piccoli errori di arrotondamento non fanno perdere una fermata.
    expect(cursorIndexForBeat(stops, 5.9995)).toBe(5);
  });

  it('avanza a piccoli passi e riparte da capo solo per tornare indietro', () => {
    expect(cursorMoves(2, 2)).toEqual({ reset: false, steps: 0 });
    expect(cursorMoves(2, 3)).toEqual({ reset: false, steps: 1 });
    expect(cursorMoves(0, 5)).toEqual({ reset: false, steps: 5 });
    expect(cursorMoves(5, 2)).toEqual({ reset: true, steps: 2 });
    expect(cursorMoves(7, 0)).toEqual({ reset: true, steps: 0 });
  });

  it('ogni evento atteso del brano di prova ha una fermata del cursore', () => {
    const steps = buildSteps(testPiece());
    const beats = steps.map((s) => s.onset);
    expect(unmatchedBeats(beats, beats)).toEqual([]);
    // Lo stesso indice serve allo spartito e ai tasti illuminati.
    steps.forEach((step, i) => expect(cursorIndexForBeat(beats, step.onset)).toBe(i));
  });

  it('segnala gli eventi che il cursore non saprebbe raggiungere', () => {
    expect(unmatchedBeats([0, 1, 2], [0, 1, 1.5, 2])).toEqual([1.5]);
    expect(unmatchedBeats([], [0, 1])).toEqual([0, 1]);
    expect(unmatchedBeats([0, 1.0004], [1])).toEqual([]);
  });

  it('le fermate non cambiano con la trasposizione: la posizione musicale resta la stessa', () => {
    const original = buildSteps(testPiece());
    const transposed = buildSteps(transposeScore(testPiece(), 5));
    expect(transposed.map((s) => s.onset)).toEqual(original.map((s) => s.onset));
    expect(transposed.map((s) => s.midis)).toEqual(original.map((s) => s.midis.map((m) => m + 5)));
  });
});

describe('metronomo', () => {
  it('sceglie l’unità del clic in base al metro', () => {
    expect(clickUnit({ beats: 4, beatType: 4 })).toBe(1);
    expect(clickUnit({ beats: 3, beatType: 4 })).toBe(1);
    expect(clickUnit({ beats: 2, beatType: 2 })).toBe(2);
    expect(clickUnit({ beats: 3, beatType: 8 })).toBe(0.5);
    expect(clickUnit({ beats: 6, beatType: 8 })).toBe(1.5);
    expect(clickUnit({ beats: 9, beatType: 8 })).toBe(1.5);
    expect(clickUnit({ beats: 12, beatType: 8 })).toBe(1.5);
  });

  it('accenta il primo movimento di ogni battuta', () => {
    const score = quarterPiece();
    expect(isAccent(score, 0)).toBe(true);
    expect(isAccent(score, 1)).toBe(false);
    expect(isAccent(score, 2)).toBe(false);
    expect(isAccent(score, 3)).toBe(false);
    expect(isAccent(score, 4)).toBe(true);
    expect(isAccent(score, 8)).toBe(true);
    expect(isAccent(score, 9)).toBe(false);
  });

  it('nel conteggio iniziale accenta come nella prima battuta', () => {
    const score = quarterPiece();
    expect(isAccent(score, -4)).toBe(true);
    expect(isAccent(score, -3)).toBe(false);
    expect(isAccent(score, -1)).toBe(false);
  });

  it('in 3/4 accenta ogni tre movimenti', () => {
    const waltz = buildScore({ title: 'Valzer', tempo: 90, time: [3, 4], rh: 'C4:q E4:q G4:q | C5:h.' });
    expect(isAccent(waltz, 0)).toBe(true);
    expect(isAccent(waltz, 1)).toBe(false);
    expect(isAccent(waltz, 3)).toBe(true);
    expect(isAccent(waltz, -3)).toBe(true);
    expect(isAccent(waltz, -2)).toBe(false);
  });
});

describe('anteprima audio', () => {
  it('converte le note MIDI in frequenze', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(57)).toBeCloseTo(220);
    expect(midiToFrequency(60)).toBeCloseTo(261.63, 1);
  });

  it('non suona le pause e non riattacca le note legate', () => {
    const score = testPiece();
    const events = previewEvents(score);
    const playable = score.notes.filter((n) => !n.rest && !n.tieStop);
    expect(events).toHaveLength(playable.length);

    // Sol legato tra la terza e la quarta battuta: un solo attacco, lungo 6 battiti (6 s a 60 BPM).
    const tied = events.filter((e) => e.midi === 67 && Math.abs(e.startSec - 8) < 1e-6);
    expect(tied).toHaveLength(1);
    expect(tied[0].durSec).toBeCloseTo(6);
    expect(events.some((e) => e.midi === 67 && Math.abs(e.startSec - 12) < 1e-6)).toBe(false);
  });

  it('gli eventi sono in ordine di tempo e seguono il tempo scelto', () => {
    const score = testPiece();
    const normal = previewEvents(score);
    for (let i = 1; i < normal.length; i++) expect(normal[i].startSec).toBeGreaterThanOrEqual(normal[i - 1].startSec);

    const fast = previewEvents(score, 120);
    expect(fast).toHaveLength(normal.length);
    fast.forEach((e, i) => {
      expect(e.midi).toBe(normal[i].midi);
      expect(e.startSec).toBeCloseTo(normal[i].startSec / 2);
      expect(e.durSec).toBeCloseTo(normal[i].durSec / 2);
    });
  });

  it('può far sentire una mano sola', () => {
    const score = testPiece();
    const right = previewEvents(score, 60, 'R');
    const left = previewEvents(score, 60, 'L');
    const both = previewEvents(score, 60, 'both');
    expect(right.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length + left.length).toBe(both.length);
    expect(Math.min(...right.map((e) => e.midi))).toBeGreaterThanOrEqual(60);
    expect(Math.max(...left.map((e) => e.midi))).toBeLessThan(60);
  });

  it('l’anteprima di un brano trasposto usa le stesse altezze dei tasti illuminati', () => {
    const transposed = transposeScore(testPiece(), -2);
    const previewPitches = [...new Set(previewEvents(transposed).map((e) => e.midi))].sort((a, b) => a - b);
    const stepPitches = [...new Set(buildSteps(transposed).flatMap((s) => s.midis))].sort((a, b) => a - b);
    expect(previewPitches).toEqual(stepPitches);
  });
});
