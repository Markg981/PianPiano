import { describe, expect, it } from 'vitest';
import { previewEvents } from '../src/audio/synth';
import { buildScore } from '../src/content/dsl';
import { playOrder, writtenBeat, writtenScore } from '../src/music/form';
import type { FormMark } from '../src/music/model';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { buildSteps } from '../src/music/timeline';

const blank = (n: number): FormMark[] => Array.from({ length: n }, () => ({}));
const numbers = (score: ReturnType<typeof buildScore>) => score.measures.map((m) => m.number);

describe('ordine di esecuzione', () => {
  it('senza segni le battute si suonano una volta, in fila', () => {
    expect(playOrder(blank(3))).toEqual([0, 1, 2]);
  });

  it('un ritornello senza segno di apertura riparte dall\'inizio', () => {
    const m = blank(4);
    m[1].repeatEnd = 2;
    expect(playOrder(m)).toEqual([0, 1, 0, 1, 2, 3]);
  });

  it('un ritornello nel mezzo riparte dal suo segno di apertura', () => {
    const m = blank(5);
    m[2].repeatStart = true;
    m[3].repeatEnd = 2;
    expect(playOrder(m)).toEqual([0, 1, 2, 3, 2, 3, 4]);
  });

  it('due ritornelli di seguito: il secondo riparte dove è finito il primo', () => {
    const m = blank(4);
    m[1].repeatEnd = 2;
    m[3].repeatEnd = 2;
    expect(playOrder(m)).toEqual([0, 1, 0, 1, 2, 3, 2, 3]);
  });

  it('prima e seconda volta: la prima si salta al secondo passaggio', () => {
    const m = blank(5);
    m[2] = { ending: [1], endingOpen: true, endingClose: 'stop', repeatEnd: 2 };
    m[3] = { ending: [2], endingOpen: true, endingClose: 'discontinue' };
    expect(playOrder(m)).toEqual([0, 1, 2, 0, 1, 3, 4]);
  });

  it('un ritornello da suonare tre volte', () => {
    const m = blank(2);
    m[1].repeatEnd = 3;
    expect(playOrder(m)).toEqual([0, 1, 0, 1, 0, 1]);
  });

  it('Da Capo al Fine: si riparte dall\'inizio e ci si ferma al Fine, senza rifare i ritornelli', () => {
    const m = blank(4);
    m[1] = { repeatEnd: 2, fine: true };
    m[3].dacapo = true;
    expect(playOrder(m)).toEqual([0, 1, 0, 1, 2, 3, 0, 1]);
  });

  it('al Da Capo dei finali si suona l\'ultimo', () => {
    const m = blank(5);
    m[1] = { ending: [1], endingOpen: true, endingClose: 'stop', repeatEnd: 2 };
    m[2] = { ending: [2], endingOpen: true, endingClose: 'discontinue', fine: true };
    m[4].dacapo = true;
    expect(playOrder(m)).toEqual([0, 1, 0, 2, 3, 4, 0, 2]);
  });
});

describe('ritornelli nei contenuti', () => {
  const piece = () =>
    buildScore({
      title: 'Con ritornello',
      tempo: 80,
      rh: 'C4:h D4:h | E4:h F4:h | G4:h A4:h | G4:w',
      lh: 'C3:w | C3:w | C3:w | C3:w',
      form: { repeat: [[1, 2]], endings: [{ first: [2, 2], second: [3, 3] }] },
    });

  it('il brano è già svolto: i motori lo percorrono in ordine', () => {
    const score = piece();
    expect(numbers(score)).toEqual([1, 2, 1, 3, 4]);
    expect(score.measures.map((m) => m.pass ?? 1)).toEqual([1, 1, 2, 1, 1]);
    expect(score.totalBeats).toBe(20);
    const steps = buildSteps(score, 'R').map((s) => s.midis[0]);
    expect(steps).toEqual([60, 62, 64, 65, 60, 62, 67, 69, 67]);
    // Gli identificatori restano unici anche per le battute suonate due volte.
    expect(new Set(score.notes.map((n) => n.id)).size).toBe(score.notes.length);
  });

  it('lo spartito scritto ha ogni battuta una volta sola', () => {
    const w = writtenScore(piece());
    expect(w.measures.map((m) => m.number)).toEqual([1, 2, 3, 4]);
    expect(w.form).toBeUndefined();
    expect(w.totalBeats).toBe(16);
  });

  it('il cursore torna indietro: dal battito suonato al battito scritto', () => {
    const score = piece();
    expect(writtenBeat(score, 0)).toBe(0);
    expect(writtenBeat(score, 6)).toBe(6);
    expect(writtenBeat(score, 8)).toBe(0); // di nuovo la battuta 1
    expect(writtenBeat(score, 10)).toBe(2);
    expect(writtenBeat(score, 12)).toBe(8); // seconda volta: battuta 3
    expect(writtenBeat(score, 16)).toBe(12);
  });

  it('il file MusicXML porta i segni e, riletto, torna lo stesso brano', () => {
    const score = piece();
    const xml = scoreToMusicXml(score);
    expect(xml.match(/<measure /g)).toHaveLength(4);
    expect(xml).toContain('<repeat direction="backward"/>');
    expect(xml).toContain('<ending number="1" type="start"/>');
    expect(xml).toContain('<ending number="2" type="discontinue"/>');
    const back = parseMusicXml(xml);
    expect(back.issues.filter((i) => i.severity === 'sequence')).toEqual([]);
    expect(back.measures.map((m) => m.number)).toEqual(numbers(score));
    expect(back.notes.filter((n) => !n.rest).map((n) => `${n.onset}:${n.midi}`)).toEqual(
      score.notes.filter((n) => !n.rest).map((n) => `${n.onset}:${n.midi}`),
    );
    expect(back.form?.marks).toEqual(score.form?.marks);
  });

  it('Da Capo al Fine', () => {
    const score = buildScore({ title: 'D.C.', tempo: 80, rh: 'C4:w | D4:w | E4:w | F4:w', form: { fine: 2 } });
    expect(numbers(score)).toEqual([1, 2, 3, 4, 1, 2]);
    const xml = scoreToMusicXml(score);
    expect(xml).toContain('D.C. al Fine');
    expect(xml).toContain('<sound fine="yes"/>');
    expect(numbers(parseMusicXml(xml))).toEqual([1, 2, 3, 4, 1, 2]);
  });

  it('anacrusi con ritornello: la battuta che chiude il ritornello completa il levare', () => {
    const score = buildScore({
      title: 'Levare',
      tempo: 80,
      time: [3, 4],
      pickup: 1,
      rh: 'G4:q | C5:h. | B4:h | G4:q A4:h | G4:h.',
      form: { repeat: [[0, 2]] },
    });
    expect(score.measures.map((m) => m.length)).toEqual([1, 3, 2, 1, 3, 2, 3, 3]);
    const back = parseMusicXml(scoreToMusicXml(score));
    expect(back.measures.map((m) => m.length)).toEqual(score.measures.map((m) => m.length));
    expect(back.totalBeats).toBe(score.totalBeats);
  });

  it('Segno e Coda non sono gestiti: il brano resta nell\'ordine scritto e lo dice', () => {
    const xml = scoreToMusicXml(buildScore({ title: 'x', tempo: 80, rh: 'C4:w | D4:w' })).replace(
      '</measure>',
      '<direction><direction-type><words>D.S. al Coda</words></direction-type><sound dalsegno="s"/></direction></measure>',
    );
    const score = parseMusicXml(xml);
    expect(score.issues.find((i) => i.code === 'jumps')?.severity).toBe('sequence');
    expect(score.measures).toHaveLength(2);
  });
});

describe('terzine, seconda voce e dinamica nei contenuti', () => {
  it('tre note di terzina durano quanto due', () => {
    const score = buildScore({ title: 'Terzine', tempo: 60, rh: 'C4:et D4:et E4:et F4:q G4:qt A4:qt B4:qt' });
    const notes = score.notes.filter((n) => !n.rest);
    expect(notes.map((n) => Math.round(n.onset * 3))).toEqual([0, 1, 2, 3, 6, 8, 10]);
    expect(notes[0].tuplet).toEqual({ actual: 3, normal: 2 });
    expect(notes[3].tuplet).toBeUndefined();
    const xml = scoreToMusicXml(score);
    expect(xml.match(/<tuplet type="start"/g)).toHaveLength(2);
    expect(xml.match(/<tuplet type="stop"/g)).toHaveLength(2);
    const back = parseMusicXml(xml);
    expect(back.notes.filter((n) => !n.rest).map((n) => Math.round(n.onset * 3))).toEqual([0, 1, 2, 3, 6, 8, 10]);
    expect(back.totalBeats).toBe(4);
  });

  it('una seconda voce tiene una nota sotto le altre', () => {
    const score = buildScore({
      title: 'Due voci',
      tempo: 60,
      rh: 'E4:q F4:q G4:h | E4:w',
      rh2: 'C4:w | _',
      lh: 'C3:w | C3:w',
      lh2: 'x:h G3:h | _',
    });
    const held = score.notes.find((n) => n.voice === 2 && n.staff === 1);
    expect(held?.midi).toBe(60);
    expect(held?.duration).toBe(4);
    expect(score.notes.filter((n) => n.voice === 2 && n.rest)).toEqual([]);
    const steps = buildSteps(score, 'both');
    expect(steps[0].midis).toEqual([48, 60, 64]);
    expect(steps.find((s) => s.onset === 2)?.midis).toEqual([55, 67]);
    const back = parseMusicXml(scoreToMusicXml(score));
    expect(buildSteps(back, 'both').map((s) => s.midis)).toEqual(steps.map((s) => s.midis));
  });

  it('i segni di dinamica restano sul loro battito e cambiano il volume dell\'ascolto', () => {
    const score = buildScore({
      title: 'Piano e forte',
      tempo: 60,
      rh: '^p C4:q D4:q ^< E4:q F4:q | ^f G4:q G4:q ^> F4:q E4:q | ^p C4:w',
    });
    expect(score.dynamics?.marks).toEqual([
      { onset: 0, level: 'p' },
      { onset: 4, level: 'f' },
      { onset: 8, level: 'p' },
    ]);
    expect(score.dynamics?.hairpins).toEqual([
      { start: 2, end: 4, kind: 'cresc' },
      { start: 6, end: 8, kind: 'dim' },
    ]);
    const xml = scoreToMusicXml(score);
    expect(xml).toContain('<dynamics><p/></dynamics>');
    expect(xml).toContain('<wedge type="crescendo"/>');
    const back = parseMusicXml(xml);
    expect(back.dynamics).toEqual(score.dynamics);
    const v = previewEvents(score).map((e) => e.velocity ?? 0);
    expect(v[0]).toBeLessThan(v[4]);
    expect(v[2]).toBe(v[1]);
    expect(v[3]).toBeGreaterThan(v[2]);
    expect(v[8]).toBeLessThan(v[5]);
  });
});
