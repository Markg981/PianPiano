import { describe, expect, it } from 'vitest';
import { LAYER_SPLIT, layerFor, nearestSample, onsetSeconds, PIANO_SAMPLES, pianoGain, playbackRate } from '../src/audio/piano';

describe('pianoforte campionato', () => {
  it('ci sono due strati di tocco, una nota ogni terza minore da La0 a Do8', () => {
    const expected = Array.from({ length: 30 }, (_, i) => 21 + 3 * i);
    for (const layer of ['soft', 'loud'] as const) {
      expect(PIANO_SAMPLES.filter((s) => s.layer === layer).map((s) => s.midi)).toEqual(expected);
    }
    expect(PIANO_SAMPLES).toHaveLength(60);
    expect(PIANO_SAMPLES.every((s) => s.url.length > 0)).toBe(true);
  });

  it('ogni nota usa il campione più vicino, spostato al massimo di un semitono', () => {
    const available = PIANO_SAMPLES.filter((s) => s.layer === 'soft').map((s) => s.midi);
    for (let midi = 21; midi <= 108; midi++) {
      const near = nearestSample(midi, available)!;
      expect(Math.abs(near - midi), `nota ${midi}`).toBeLessThanOrEqual(1);
    }
    expect(nearestSample(60, available)).toBe(60);
    expect(nearestSample(61, available)).toBe(60);
    expect(nearestSample(62, available)).toBe(63);
  });

  it('senza campioni abbastanza vicini non ne propone nessuno', () => {
    expect(nearestSample(60, [])).toBeNull();
    expect(nearestSample(60, [21, 24])).toBeNull();
    expect(nearestSample(60, [57, 66])).toBe(57);
  });

  it('un semitono in più è una lettura più veloce del 5,9%, un’ottava il doppio', () => {
    expect(playbackRate(60, 60)).toBe(1);
    expect(playbackRate(61, 60)).toBeCloseTo(1.05946, 4);
    expect(playbackRate(59, 60)).toBeCloseTo(0.94387, 4);
    expect(playbackRate(72, 60)).toBeCloseTo(2, 10);
  });

  it('il tocco leggero e quello deciso hanno il loro strato', () => {
    expect(layerFor(1)).toBe('soft');
    expect(layerFor(LAYER_SPLIT - 1)).toBe('soft');
    expect(layerFor(LAYER_SPLIT)).toBe('loud');
    expect(layerFor(127)).toBe('loud');
  });

  it('il volume cresce sempre con la forza e non è mai zero', () => {
    let last = 0;
    for (let v = 1; v <= 127; v++) {
      const g = pianoGain(v);
      expect(g).toBeGreaterThan(last);
      last = g;
    }
    expect(pianoGain(0)).toBeGreaterThan(0);
    expect(pianoGain(127)).toBeCloseTo(1, 10);
    expect(pianoGain(300)).toBeCloseTo(1, 10);
  });

  it('salta il silenzio in testa al file e si ferma un millisecondo prima del suono', () => {
    const rate = 1000;
    const data = new Float32Array(500);
    for (let i = 40; i < 500; i++) data[i] = 0.5;
    expect(onsetSeconds(data, rate)).toBeCloseTo(0.039, 6);
    expect(onsetSeconds(new Float32Array(500), rate)).toBe(0);
    const immediate = new Float32Array(100).fill(0.3);
    expect(onsetSeconds(immediate, rate)).toBe(0);
  });
});
