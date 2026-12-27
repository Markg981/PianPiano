import { describe, expect, it } from 'vitest';
import { libraryPieceFromImported } from '../src/content/packs';
import { buildScore } from '../src/content/dsl';
import { fingeringPlan, handPoses, keyCenter } from '../src/music/fingering';
import { midiToScore, type ParsedMidi } from '../src/music/midi-file/parse';
import { splitHands } from '../src/music/midi-file/notate';
import type { Hand, Score } from '../src/music/model';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml, typeFromDuration } from '../src/music/musicxml/serialize';
import { buildSteps } from '../src/music/timeline';

type N = [onset: number, duration: number, midi: number];
function midi(notes: N[], timeSig = { beats: 4, beatType: 4 }): ParsedMidi {
  const list = notes.map(([o, d, m]) => ({ midi: m, startTick: Math.round(o * 480), endTick: Math.round((o + d) * 480), channel: 1 }));
  const pitches = notes.map((n) => n[2]);
  return {
    format: 0, ppq: 480, tempoBpm: 100, tempoChanges: 0, timeSig, timeSigChanges: 0, key: null, percussionNotes: 0, totalTicks: 0,
    tracks: [{ index: 0, name: '', channel: 1, notes: list, low: Math.min(...pitches), high: Math.max(...pitches), averagePitch: 0 }],
  };
}
const right = (notes: N[], ts?: { beats: number; beatType: number }) => midiToScore(midi(notes, ts), { 0: 'R' }, 'x');

/** Ogni battuta di ogni pentagramma deve essere piena, senza sovrapposizioni e con figure scrivibili. */
function checkNotation(score: Score) {
  for (const st of score.staves) {
    for (const m of score.measures) {
      const spans = new Map<number, number>();
      for (const n of score.notes.filter((x) => x.staff === st.staff && x.measureIndex === m.index)) {
        if (spans.has(n.onset)) expect(spans.get(n.onset)).toBe(n.duration);
        spans.set(n.onset, n.duration);
        const wholeRest = n.rest && Math.abs(n.duration - m.length) < 1e-6;
        if (!wholeRest) expect(typeFromDuration(n.duration, n.tuplet), `durata ${n.duration}`).toBeDefined();
      }
      let t = m.start;
      for (const [onset, d] of [...spans].sort((a, b) => a[0] - b[0])) {
        expect(onset).toBeCloseTo(t, 4);
        t = onset + d;
      }
      expect(t).toBeCloseTo(m.start + m.length, 4);
    }
  }
  const reread = parseMusicXml(scoreToMusicXml(score));
  const attacks = (s: Score) => buildSteps(s).filter((x) => !x.isRest).map((x) => [x.onset.toFixed(3), x.midis]);
  expect(attacks(reread)).toEqual(attacks(score));
}

describe('da MIDI a spartito', () => {
  it('scrive semiminime, pause e note legate oltre la stanghetta', () => {
    const s = right([[0, 1, 60], [1, 1, 62], [3, 2, 64], [6, 1, 65]]);
    checkNotation(s);
    const line = s.notes.map((n) => [n.onset, n.duration, n.rest ? 'p' : n.midi, n.tieStart]);
    expect(line).toEqual([
      [0, 1, 60, false], [1, 1, 62, false], [2, 1, 'p', false], [3, 1, 64, true],
      [4, 1, 64, false], [5, 1, 'p', false], [6, 1, 65, false], [7, 1, 'p', false],
    ]);
  });

  it('riconosce le terzine e non le confonde con i sedicesimi', () => {
    const s = right([[0, 0.33, 60], [0.33, 0.33, 62], [0.67, 0.33, 64], [1, 0.25, 65], [1.25, 0.25, 64], [1.5, 0.5, 62], [2, 2, 60]]);
    checkNotation(s);
    expect(s.notes.filter((n) => n.tuplet).map((n) => n.midi)).toEqual([60, 62, 64]);
    expect(s.notes.find((n) => n.onset === 1.25)?.duration).toBe(0.25);
  });

  it('rispetta 3/4 e 6/8', () => {
    checkNotation(right([[0, 3, 60], [3, 1, 62], [4, 2, 64]], { beats: 3, beatType: 4 }));
    checkNotation(right([[0, 0.5, 60], [0.5, 0.5, 62], [1, 0.5, 64], [1.5, 1.5, 65], [3, 1, 64], [4, 2, 60]], { beats: 6, beatType: 8 }));
  });

  it.each([7, 11, 42, 99, 1234])('non perde note né battute piene con esecuzioni imprecise (%i)', (start) => {
    let seed = start;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const ts of [{ beats: 4, beatType: 4 }, { beats: 3, beatType: 4 }, { beats: 6, beatType: 8 }, { beats: 5, beatType: 4 }]) {
      const notes: N[] = [];
      for (let t = 0; t < 40; t += [0.25, 1 / 3, 0.5, 1, 1.5][Math.floor(rnd() * 5)]) {
        notes.push([Math.max(0, t + (rnd() - 0.5) * 0.03), 0.1 + rnd() * 2, 40 + Math.floor(rnd() * 45)]);
      }
      const s = midiToScore(midi(notes, ts), { 0: 'both' }, 'x');
      checkNotation(s);
      const attacks = s.notes.filter((n) => !n.rest && !n.tieStop);
      expect(attacks.map((n) => n.midi).sort()).toEqual(notes.map((n) => n[2]).sort());
    }
  });

  it('avvisa quando il ritmo non segue il battito', () => {
    const free = right(Array.from({ length: 30 }, (_, i): N => [i * 0.77 + 0.1 * Math.sin(i * 3), 0.5, 60 + (i % 5)]));
    const strict = right([[0, 1, 60], [1, 1, 62]]);
    expect(strict.issues.some((i) => i.code === 'midi-free-timing')).toBe(false);
    checkNotation(free);
    expect(free.issues.some((i) => i.code === 'midi-free-timing')).toBe(true);
  });

  it('stima l’armatura senza dichiararla certa', () => {
    const s = right([67, 69, 71, 72, 74, 76, 78, 79].map((m, i): N => [i, 1, m]));
    expect(s.key).toEqual({ fifths: 1, mode: 'major', reliable: false });
    // Inno alla gioia in Do: tanti Mi e Sol, ma il Fa è naturale.
    const hymn = right([64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62].map((m, i): N => [i, 1, m]));
    expect(hymn.key.fifths).toBe(0);
  });

  it('divide una traccia sola tra le mani', () => {
    const notes = [48, 55, 48, 55].flatMap((l, i) => [
      { id: `l${i}`, onset: i, end: i + 1, midi: l },
      { id: `r${i}`, onset: i, end: i + 1, midi: 72 + i },
    ]);
    for (const n of splitHands(notes)) expect(n.hand).toBe(n.id[0] === 'l' ? 'L' : 'R');
  });

  it('dà lo spartito anche ai MIDI importati prima', () => {
    const s = right([[0, 1, 60], [1, 1, 62]]);
    const old: Score = { ...s, notated: undefined, notes: s.notes.filter((n) => !n.rest) };
    const piece = libraryPieceFromImported({ id: 'a', title: 'A', format: 'midi', fileName: 'a.mid', score: old });
    expect(piece.score.notated).toBe(true);
    checkNotation(piece.score);
  });
});

describe('dita e mani', () => {
  const fingers = (rh: string, hand: Hand = 'R') => {
    const steps = buildSteps(buildScore({ title: 't', tempo: 60, [hand === 'R' ? 'rh' : 'lh']: rh } as never));
    const plan = fingeringPlan(steps);
    return steps.filter((s) => !s.isRest).map((s) => s.midis.map((m) => plan.get(s.id)![m]));
  };

  it('cinque note vicine: un dito per tasto', () => {
    expect(fingers('C4:q D4:q E4:q F4:q | G4:w').flat()).toEqual([1, 2, 3, 4, 5]);
  });

  it('scala di Do: passa il pollice dopo il medio', () => {
    expect(fingers('C4:q D4:q E4:q F4:q | G4:q A4:q B4:q C5:q').flat()).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
  });

  it('accordo di tre note: 1-3-5', () => {
    expect(fingers('C4+E4+G4:w')).toEqual([[1, 3, 5]]);
  });

  it('nota ribattuta: stesso dito', () => {
    const f = fingers('C4:q C4:q C4:h').flat();
    expect(new Set(f).size).toBe(1);
  });

  it('le mani hanno cinque dita, e quello che suona sta sul suo tasto', () => {
    const steps = buildSteps(buildScore({ title: 't', tempo: 60, rh: 'C4:h E4:h | G4:w', lh: 'r:w | C3:w' }));
    const plan = fingeringPlan(steps);
    const first = handPoses(steps, 0, plan);
    expect(first.map((h) => [h.hand, h.playing, h.fingers.length])).toEqual([['L', false, 5], ['R', true, 5]]);
    const pressing = first[1].fingers.filter((f) => f.midi !== undefined);
    expect(pressing).toHaveLength(1);
    expect(pressing[0]).toMatchObject({ midi: 60, x: keyCenter(60) });
    const xs = first[1].fingers.map((f) => f.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });
});
