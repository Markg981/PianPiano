import { describe, expect, it } from 'vitest';
import { previewEvents, STACCATO_LENGTH } from '../src/audio/synth';
import { buildScore } from '../src/content/dsl';
import { LESSONS } from '../src/content/lessons';
import { PIECE_SOURCES } from '../src/content/pieces';
import { parseMusicXml } from '../src/music/musicxml/parse';
import { scoreToMusicXml } from '../src/music/musicxml/serialize';

const phrase = () =>
  buildScore({
    title: 'Arco e puntini',
    tempo: 60,
    rh: '(C4:q D4:q E4:h) | G4:q! E4:q! C4:h',
    lh: 'C3:w | (C3+E3:h G3:h)',
  });

const marks = (score: ReturnType<typeof phrase>) =>
  score.notes
    .filter((n) => !n.rest)
    .map((n) => `${n.staff}:${n.onset}:${n.midi}${n.slurStart ? '(' : ''}${n.slurStop ? ')' : ''}${n.staccato ? '!' : ''}`);

describe('legato e staccato scritti sullo spartito', () => {
  it('la notazione testuale segna archi e puntini', () => {
    const score = phrase();
    const rh = score.notes.filter((n) => n.staff === 1 && !n.rest);
    expect(rh.map((n) => !!n.slurStart)).toEqual([true, false, false, false, false, false]);
    expect(rh.map((n) => !!n.slurStop)).toEqual([false, false, true, false, false, false]);
    expect(rh.map((n) => !!n.staccato)).toEqual([false, false, false, true, true, false]);
    // Sopra un accordo l'arco si scrive una volta sola.
    const lh = score.notes.filter((n) => n.staff === 2 && n.measureIndex === 1);
    expect(lh.filter((n) => n.slurStart)).toHaveLength(1);
    expect(lh.filter((n) => n.slurStop)).toHaveLength(1);
  });

  it('rifiuta archi aperti e mai chiusi, chiusi senza essere aperti, o sulle pause', () => {
    const bad = (rh: string) => () => buildScore({ title: 'x', tempo: 60, rh });
    expect(bad('(C4:q D4:q E4:h')).toThrow(/arco/);
    expect(bad('C4:q D4:q E4:h)')).toThrow();
    expect(bad('(C4:q (D4:q E4:h)')).toThrow();
    expect(bad('(C4:q D4:q r:h)')).toThrow();
    expect(bad('C4:q r:q! E4:h')).toThrow();
  });

  it('archi e puntini sopravvivono a scrittura e rilettura in MusicXML', () => {
    const score = phrase();
    const xml = scoreToMusicXml(score);
    expect(xml.match(/<slur type="start"/g)).toHaveLength(2);
    expect(xml.match(/<slur type="stop"/g)).toHaveLength(2);
    expect(xml.match(/<staccato\/>/g)).toHaveLength(2);
    expect(marks(parseMusicXml(xml))).toEqual(marks(score));
  });

  it('un arco tagliato a metà non viene scritto', () => {
    const score = phrase();
    // Come in un estratto che si ferma prima della fine dell'arco.
    const cut = { ...score, notes: score.notes.filter((n) => !(n.staff === 1 && n.slurStop)) };
    const xml = scoreToMusicXml(cut);
    expect(xml.match(/<slur type="start"/g)).toHaveLength(1);
    expect(xml.match(/<slur type="stop"/g)).toHaveLength(1);
    const noStart = { ...score, notes: score.notes.filter((n) => !n.slurStart) };
    expect(scoreToMusicXml(noStart)).not.toContain('<slur');
  });

  it('legge i puntini e gli archi di un file esterno, ignorando gli archi annidati', () => {
    const note = (step: string, extra: string) =>
      `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${extra}</note>`;
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${note(
      'C',
      '<notations><slur type="start" number="1"/><slur type="start" number="2"/></notations>',
    )}${note('D', '<notations><slur type="stop" number="2"/><articulations><staccato/></articulations></notations>')}${note(
      'E',
      '<notations><slur type="stop"/></notations>',
    )}${note('F', '<notations><articulations><staccatissimo/></articulations></notations>')}</measure></part></score-partwise>`;
    const score = parseMusicXml(xml);
    expect(marks(score)).toEqual(['1:0:60(', '1:1:62!', '1:2:64)', '1:3:65!']);
  });

  it('nell’ascolto una nota staccata dura meno del suo valore', () => {
    const events = previewEvents(phrase(), 60, 'R');
    const byMidi = (midi: number, at: number) => events.find((e) => e.midi === midi && Math.abs(e.startSec - at) < 1e-6)!;
    expect(byMidi(60, 0).durSec).toBeCloseTo(1);
    expect(byMidi(67, 4).durSec).toBeCloseTo(STACCATO_LENGTH);
    expect(byMidi(64, 5).durSec).toBeCloseTo(STACCATO_LENGTH);
    expect(byMidi(60, 6).durSec).toBeCloseTo(2);
  });

  it('le lezioni sul legato e sullo staccato mostrano quello che spiegano', () => {
    const specOf = (id: string) => {
      const lesson = LESSONS.find((l) => l.id === id)!;
      const specs = [lesson.example, lesson.exercise.kind === 'play' ? lesson.exercise.spec : undefined, lesson.check.kind === 'play' ? lesson.check.spec : undefined];
      return specs.filter((s): s is NonNullable<typeof s> => !!s).map((s) => buildScore(s));
    };
    for (const score of specOf('u13-legato')) expect(score.notes.some((n) => n.slurStart)).toBe(true);
    for (const score of specOf('u13-staccato')) expect(score.notes.some((n) => n.staccato)).toBe(true);
    const piece = (id: string) => buildScore(PIECE_SOURCES.find((p) => p.id === id)!.spec);
    expect(piece('ninna-nanna').notes.filter((n) => n.slurStart).length).toBeGreaterThanOrEqual(6);
    const canta = piece('canta-e-saltella');
    expect(canta.notes.some((n) => n.staccato)).toBe(true);
    expect(canta.notes.some((n) => n.slurStart)).toBe(true);
  });
});
