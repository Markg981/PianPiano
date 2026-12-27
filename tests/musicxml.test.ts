import { describe, expect, it } from 'vitest';
import { hasSequenceIssues } from '../src/music/model';
import { ImportError, parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';
import { buildSteps } from '../src/music/timeline';
import { INVALID_XML, NO_NOTES, NOT_MUSICXML, TIMEWISE, WITH_REPEAT, testPiece } from './fixtures';

function errorCode(fn: () => unknown): string | null {
  try {
    fn();
  } catch (e) {
    if (e instanceof ImportError) return e.code;
    throw e;
  }
  return null;
}

describe('MusicXML: lettura e scrittura', () => {
  it('il brano di prova sopravvive a scrittura e rilettura', () => {
    const original = testPiece();
    const xml = scoreToMusicXml(original);
    const reread = parseMusicXml(xml);

    expect(reread.title).toBe(original.title);
    expect(reread.tempoBpm).toBe(60);
    expect(reread.measures).toHaveLength(4);
    expect(reread.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
    expect(reread.totalBeats).toBe(16);

    const flat = (s: typeof original) =>
      buildSteps(s).map((st) => ({ onset: st.onset, midis: st.midis, rest: st.isRest, measure: st.measureIndex }));
    expect(flat(reread)).toEqual(flat(original));
  });

  it('legge accordi, pause, legature e due pentagrammi', () => {
    const score = parseMusicXml(scoreToMusicXml(testPiece()));
    const chord = score.notes.filter((n) => n.staff === 1 && n.measureIndex === 1 && n.onset === 4 && !n.rest);
    expect(chord.map((n) => n.midi).sort()).toEqual([60, 64, 67]);

    const tied = score.notes.filter((n) => n.midi === 67 && n.measureIndex >= 2);
    expect(tied).toHaveLength(2);
    expect(tied[0].tieStart).toBe(true);
    expect(tied[0].soundingDuration).toBe(6); // intero + metà
    expect(tied[1].tieStop).toBe(true);

    expect(score.notes.some((n) => n.rest && n.staff === 1 && n.onset === 3)).toBe(true);
    expect(new Set(score.notes.map((n) => n.staff))).toEqual(new Set([1, 2]));
  });

  it('gli identificativi delle note sono stabili tra due letture dello stesso file', () => {
    const xml = scoreToMusicXml(testPiece());
    const a = parseMusicXml(xml).notes.map((n) => n.id);
    const b = parseMusicXml(xml).notes.map((n) => n.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });

  it('un file con le mani dedotte dal pentagramma lo dichiara', () => {
    const score = parseMusicXml(scoreToMusicXml(testPiece()));
    expect(score.issues.some((i) => i.code === 'hands-assumed')).toBe(true);
    expect(score.staves.every((s) => s.handSource !== 'explicit')).toBe(true);
  });
});

describe('MusicXML: file non validi o non gestiti', () => {
  it('rifiuta XML danneggiato', () => {
    expect(errorCode(() => parseMusicXml(INVALID_XML))).toBe('invalid-xml');
  });

  it('rifiuta testo che non è XML', () => {
    expect(errorCode(() => parseMusicXml('questo non è uno spartito'))).toBe('invalid-xml');
  });

  it('rifiuta XML che non è MusicXML', () => {
    expect(errorCode(() => parseMusicXml(NOT_MUSICXML))).toBe('not-musicxml');
  });

  it('rifiuta il formato score-timewise con un messaggio dedicato', () => {
    expect(errorCode(() => parseMusicXml(TIMEWISE))).toBe('timewise');
  });

  it('rifiuta uno spartito senza note suonabili', () => {
    expect(errorCode(() => parseMusicXml(NO_NOTES))).toBe('no-notes');
  });

  it('rifiuta un archivio .mxl compresso', () => {
    expect(errorCode(() => parseMusicXml('PK\u0003\u0004contenuto compresso'))).toBe('compressed-mxl');
  });

  it('rifiuta un file troppo grande', () => {
    const big = '<score-partwise>' + ' '.repeat(11 * 1024 * 1024) + '</score-partwise>';
    expect(errorCode(() => parseMusicXml(big))).toBe('too-large');
  });

  it('svolge i ritornelli: le battute arrivano nell\'ordine in cui si suonano', () => {
    const score = parseMusicXml(WITH_REPEAT);
    expect(hasSequenceIssues(score)).toBe(false);
    expect(score.issues.find((i) => i.code === 'repeats-unfolded')?.severity).toBe('info');
    expect(buildSteps(score).map((s) => s.midis)).toEqual([[60], [62], [60], [62]]);
    expect(score.measures.map((m) => [m.number, m.written, m.pass ?? 1])).toEqual([
      [1, 0, 1],
      [2, 1, 1],
      [1, 0, 2],
      [2, 1, 2],
    ]);
  });

  it('un brano senza ritornelli non ha avvisi di sequenza', () => {
    expect(hasSequenceIssues(parseMusicXml(scoreToMusicXml(testPiece())))).toBe(false);
  });
});
